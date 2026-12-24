// The private search: the visitor's list, the sealed questions and what came back.
// It lives in memory only. The page reads list, results(), reservations, lost and sent. The agents
// get what status(), seal(), open() and reserve() return, which holds item numbers and never
// a medicine's name, form or id.
import { openAnswer, sealLetter, sealSearch } from "../kit/sealed-search.js";
import { findMedicine } from "../kit/catalogue.js";
import { countNames } from "./names.js";
import { findPharmacy, PHARMACIES, TIME_ZONE } from "./pharmacies.js";
import { isClock, planVisit, readTimes, sameDay } from "./plan.js";

export const MAX_ITEMS = 4;
const refuse = (reason) => ({ ok: false, reason });
const visitClock = new Intl.DateTimeFormat("en-GB", { weekday: "short", hour: "2-digit", minute: "2-digit", timeZone: TIME_ZONE, timeZoneName: "short" });
/** Such as "Thu 18:00 GMT", on the pharmacies' clock. */
export const visitTime = (at) => visitClock.format(at).replace(",", "").replace("GMT+0", "GMT");
const NOTHING_PICKED = "Nothing is picked in the private panel yet. Ask the visitor to pick a medicine there. Do not ask for its name.";

/** When to reserve what a stop collects. The page shows the same words. */
export function howToReserve({ items, order, reserveFrom, holdMs }) {
  const named = (list) => (list.length === 1 ? `item ${list[0]}` : `items ${list.join(" and ")}`);
  const shelf = items.filter((item) => !order.includes(item));
  return [
    order.length && `Reserve ${named(order)} today: the pharmacy has to order it.`,
    shelf.length && `Reserve ${named(shelf)} ${reserveFrom ? `after ${visitTime(reserveFrom)}` : "shortly before you go"}: a pack is held for ${Math.round(holdMs / 360_000) / 10} opening hours.`,
  ].filter(Boolean).join(" ");
}

/** A short line of text from a pharmacy, or null. A pharmacy can send anything. */
const line = (value, length) => (typeof value === "string" && value.trim() && value.length <= length ? value.trim() : null);

/** The pharmacy's words on whether it is open. The agents read them, so a medicine's name in them drops them. */
const readHours = (value) => (line(value, 80) && countNames(value) === 0 ? line(value, 80) : null);

/** What the page knows about one message, from the moment it is sent until the agents are done. */
const newMessage = () => ({
  direct: false, // sent by the page itself (direct.js), without the agents
  locked: false, // the list is sealed, so it cannot change
  searches: null, // sly_data.sealed_searches
  secrets: null, // one sealed-search state per pharmacy
  asked: new Map(), // pharmacies contacted -> the sly_data keys handed to their agents
  allowed: new Set(), // pharmacies this message may contact, from the moment the visitor is asked
  opened: -1, // how many sealed answers had come back when they were last opened
  writers: new Map(), // sly_data key -> the pharmacies that wrote it
  reserving: null, // {id, pharmacy, letter, mayHold}; mayHold is what its window ended with
});

export class PrivateSearch extends EventTarget {
  #picks = [];
  #results = null; // pharmacy id -> {answered, asked, at, items, hours, times, publicKey}
  #direct = false; // the page asked for these results itself, without the agents
  #plan = null; // the last visit planned from these results
  #letters = new Map(); // "pharmacy id" -> {id, pharmacy, letter, publicKey, lostAt}: sealed, and no code came back
  #reservations = []; // {id, pharmacy, text, ends}
  #message = newMessage();
  #now;

  constructor({ now = Date.now } = {}) {
    super();
    this.#now = now;
    this.sent = []; // {at, pharmacy, points} or {at, pharmacy, letter, reader}, exactly as received
  }

  #changed() {
    this.dispatchEvent(new Event("change"));
  }

  // ---- For the page

  get list() {
    return this.#picks.map((id, i) => ({ item: i + 1, ...findMedicine(id) }));
  }

  get locked() {
    return this.#message.locked;
  }

  /** The pharmacy whose sealed reservation this message carries, or null. */
  get reserving() {
    return this.#message.reserving?.pharmacy ?? null;
  }

  /** The visit planned from the current results: planVisit()'s answer with what was asked, or null. */
  get visit() {
    return this.#plan;
  }

  /**
   * May this message contact this pharmacy? Whoever holds a sealed reservation can have it opened,
   * so once one is sealed no other pharmacy is contacted, and after another was, none is sealed.
   * The agents choose whom to call, and a model can choose wrong.
   */
  mayContact(pharmacy) {
    const { reserving, allowed } = this.#message;
    if (reserving && reserving.pharmacy !== pharmacy) return false;
    allowed.add(pharmacy);
    return true;
  }

  /** Returns {ok, cleared}: cleared is true when earlier results no longer fit the list. */
  add(id) {
    if (!findMedicine(id)) return refuse("This medicine is not in the catalogue.");
    if (this.#picks.includes(id)) return refuse("It is already on your list.");
    if (this.#picks.length >= MAX_ITEMS) return refuse(`A search takes up to ${MAX_ITEMS} medicines. Remove one first.`);
    return this.#setPicks([...this.#picks, id]);
  }

  remove(id) {
    return this.#setPicks(this.#picks.filter((pick) => pick !== id));
  }

  #setPicks(picks) {
    if (this.locked) return refuse("Your list is sealed for the question on its way. Change it when the answers are in.");
    const cleared = this.#results !== null;
    this.#picks = picks;
    this.#results = null;
    this.#plan = null;
    this.#changed();
    return { ok: true, cleared };
  }

  /** One row per pharmacy, or null before the first search of this list. */
  results() {
    return this.#results && PHARMACIES.map((p) => ({ pharmacy: p.id, name: p.name, ...this.#results.get(p.id) }));
  }

  /** The current results came without the agents, so no AI read them. */
  get direct() {
    return this.#direct;
  }

  /** This message sealed a search and nobody has opened an answer yet. */
  get unanswered() {
    return this.#message.secrets !== null && this.#message.opened < 0;
  }

  /** Every code of this visit. `ended`: the pharmacy no longer holds it. */
  get reservations() {
    return this.#reservations.map((r) => ({ ...r, ended: r.ends <= this.#now() }));
  }

  isReserved(pharmacy, id) {
    return this.reservations.some((r) => r.pharmacy === pharmacy && r.id === id && !r.ended);
  }

  /** What a pharmacy may be holding without its code here: {id, pharmacy, lostAt}. */
  get lost() {
    return [...this.#letters.values()].filter((l) => l.lostAt).map(({ id, pharmacy, lostAt }) => ({ id, pharmacy, lostAt }));
  }

  // ---- What the runtime's trace tells the page about one message

  beginMessage({ direct = false } = {}) {
    this.#message = { ...newMessage(), direct };
  }

  /** The runtime contacted a pharmacy, and handed its agent these sly_data keys if it got that far. */
  noteAsked(pharmacy, keys = []) {
    const { asked } = this.#message;
    asked.set(pharmacy, [...(asked.get(pharmacy) ?? []), ...keys]);
  }

  /** The pharmacy's own code, which reads this key, ran. Returns whether its agent had one to give. */
  noteReceived(pharmacy, key) {
    const { asked, searches, reserving } = this.#message;
    if (!asked.get(pharmacy)?.includes(key)) return false;
    this.sent.push({ at: this.#now(), pharmacy, ...(key === "sealed_searches" ? { points: searches[pharmacy].points } : { letter: reserving.letter, reader: reserving.pharmacy }) });
    this.#changed();
    return true;
  }

  /** A pharmacy's network handed back these sly_data keys, its own or not. */
  noteWritten(pharmacy, keys) {
    const { writers } = this.#message;
    for (const key of keys) writers.set(key, new Set(writers.get(key)).add(pharmacy));
  }

  /** Only this pharmacy wrote this key in this message. Siblings overwrite each other's keys. */
  #isFrom(pharmacy, key) {
    const writers = this.#message.writers.get(key);
    return writers?.size === 1 && writers.has(pharmacy);
  }

  /** The pharmacy's window gave an answer about the letter. mayHold: false when nothing is on hold. */
  noteWindow(pharmacy, mayHold) {
    const { reserving } = this.#message;
    if (reserving?.pharmacy === pharmacy) reserving.mayHold = mayHold;
  }

  /** The message is over. `slyData` is what the chat keeps privately, also from earlier messages. */
  endMessage(slyData = {}, failed = false) {
    const { reserving } = this.#message;
    const from = (key) => (reserving && this.#isFrom(reserving.pharmacy, key) ? slyData[key] : null);
    const text = !failed && line(from("reservation"), 120);
    const ends = Date.parse(from("reservation_ends"));
    this.beginMessage();
    if (reserving) {
      const { id, pharmacy, mayHold } = reserving;
      const letter = this.#letters.get(`${pharmacy} ${id}`);
      if (text) {
        this.#reservations.push({ id, pharmacy, text, ends });
        this.#letters.delete(`${pharmacy} ${id}`);
      } else if (mayHold !== undefined) letter.lostAt = mayHold ? this.#now() : null;
    }
    this.#changed();
  }

  // ---- For the agents

  status() {
    const state = ({ lostAt, ended }) => (lostAt ? "no code came back: the pharmacy may be holding it. Reserving it again is safe: a pack still on hold keeps its code" : ended ? "ended: the pharmacy no longer holds it" : "reserved");
    return {
      ok: true,
      items: this.#picks.length,
      results: this.#results && PHARMACIES.map((p) => this.#row(p, this.#results.get(p.id))),
      reservations: [...this.reservations, ...this.lost].map((r) => ({ item: this.#picks.indexOf(r.id) + 1 || null, pharmacy: r.pharmacy, status: state(r) })),
      pharmacies: PHARMACIES.map(({ id, name, origin }) => ({ pharmacy: id, name, url: `${origin}/` })),
    };
  }

  #row({ id, name }, { answered, items }) {
    return { pharmacy: id, name, answered, ...(answered ? { items: items.map((x) => ({ ...x })) } : {}) };
  }

  /** Seal the list once per pharmacy, so two pharmacies cannot compare what they got. */
  async seal() {
    const [message, picks] = [this.#message, this.#picks];
    if (picks.length === 0) return refuse(NOTHING_PICKED);
    message.locked = true;
    const asked = picks.flatMap((id) => [`have:${id}`, `tomorrow:${id}`]);
    const all = await Promise.all(PHARMACIES.map(async ({ id }) => [id, await sealSearch(asked, id)]));
    if (!message.searches) { // asked twice in one message: the first one counts
      message.secrets = new Map(all.map(([id, { state }]) => [id, state]));
      message.searches = Object.fromEntries(all.map(([id, { request }]) => [id, request]));
    }
    this.#changed();
    return { ok: true, items: picks.length, pharmacies: PHARMACIES.map((p) => p.id), sly_data: { sealed_searches: message.searches } };
  }

  /** Open the pharmacies' sealed answers. Only this page can: it has the one-time secrets. */
  async open(slyData = {}) {
    const [{ asked, direct, secrets }, picks] = [this.#message, this.#picks];
    if (!secrets) return refuse("There is no sealed search in this message. Seal the search and ask the pharmacies first.");
    this.#message.opened = this.#message.writers.size;
    const rows = await Promise.all(PHARMACIES.map(async ({ id }) => {
      try {
        const key = `sealed_answer_${id}`;
        if (!this.#isFrom(id, key)) throw new Error("Another site wrote this answer, or nobody did.");
        const answer = slyData[key];
        const found = new Set(await openAnswer(answer, secrets.get(id)));
        const items = picks.map((pick, i) => ({
          item: i + 1,
          availability: found.has(`have:${pick}`) ? "now" : found.has(`tomorrow:${pick}`) ? "tomorrow" : "not_listed",
        }));
        return [id, { answered: true, asked: true, at: this.#now(), items, hours: readHours(answer.hours), times: readTimes(answer.times), publicKey: answer.publicKey }];
      } catch {
        return [id, { answered: false, asked: asked.has(id), at: this.#now() }]; // no answer, or not a readable one
      }
    }));
    if (picks !== this.#picks) return refuse("The list changed while the answers were being opened. Search again.");
    this.#direct = direct;
    // A pharmacy left out this time keeps the answer it gave for the same list.
    this.#plan = null;
    this.#results = new Map(rows.map(([id, row]) => [id, (!row.asked && this.#results?.get(id)) || row]));
    this.#changed();
    // status() leaves openNow out: later in the chat it may no longer be true.
    return { ok: true, results: rows.map(([id, row]) => ({ ...this.#row(findPharmacy(id), row), ...(row.answered ? { openNow: row.hours ?? "unknown" } : {}) })) };
  }

  /** Plan a visit, and first open what came back in this message and is not open yet: one step less for the agents. */
  async openAndPlan(slyData, args) {
    const { asked, opened, secrets, writers } = this.#message;
    if (secrets && asked.size === 0) return refuse("The search is sealed, but no pharmacy was asked. Ask them now, then call this again.");
    if (secrets && writers.size > opened) await this.open(slyData);
    return this.plan(args);
  }

  /** Where and when to collect the items, worked out from the last results. Changes nothing outside the page. */
  plan({ day = "today", after, before } = {}) {
    if (this.#picks.length === 0) return refuse(NOTHING_PICKED);
    if (!this.#results) return refuse("There are no results for the current list. Search first.");
    // "Tomorrow" in an answer is the day after the search.
    if (this.results().some((r) => r.answered && !sameDay(r.at, this.#now()))) return refuse("The results are from an earlier day. Search again first.");
    if (![after, before].every((time) => time === undefined || isClock(time))) return refuse("Write times as HH:MM on a 24-hour clock, such as 18:00, and call this again.");
    if (after && before && before <= after) return refuse("The visit must end after it starts.");
    const wanted = this.#picks.map((_, i) => i + 1);
    const plan = planVisit(this.results(), wanted, { day, after, before }, this.#now());
    this.#plan = { ...plan, day, after, before, unknown: this.results().filter((r) => !r.answered || !r.times).map((r) => r.pharmacy) };
    this.#changed();
    const say = (stops) => stops.map((s) => ({
      pharmacy: s.name, items: s.items, arrive: `${visitTime(s.from)} or later`, leaveBy: visitTime(s.to), howToReserve: howToReserve(s),
    }));
    const { stops, missing, nearest, unknown } = this.#plan;
    return {
      ok: true, day, ...(after && { after }), ...(before && { before }),
      oneStop: stops.length === 1 && missing.length === 0,
      stops: say(stops),
      itemsWithoutAStop: missing,
      ...(nearest?.stops.length && { nothingFitsThen: true, firstPossible: say(nearest.stops) }),
      ...(unknown.length && { leftOut: unknown }),
      note: "Reserving is a separate message for each item.",
    };
  }

  /** Seal one item to one pharmacy, which alone can open it. */
  async reserve({ pharmacy, item }) {
    const [message, shop, id] = [this.#message, findPharmacy(pharmacy), this.#picks[item - 1]];
    if (this.#picks.length === 0) return refuse(NOTHING_PICKED);
    if (!id) return refuse(`There is no item ${item} in the private panel.`);
    if (this.isReserved(pharmacy, id)) return refuse(`Item ${item} is already reserved at ${shop.name}. The page shows the visitor the code.`);
    const row = this.#results?.get(pharmacy);
    let kept = this.#letters.get(`${pharmacy} ${id}`);
    if (!kept?.lostAt) { // a pack that may be on hold can be the last one, and no longer listed
      if (!row) return refuse("There are no results for the current list. Search first, then reserve in the next message.");
      if (!row.answered) return refuse(`${shop.name} has not answered for the current list. Search again first.`);
      if (row.items[item - 1].availability === "not_listed") return refuse(`The last search did not find item ${item} at ${shop.name}.`);
    }
    if (message.asked.has(pharmacy)) return refuse(`This message already asked ${shop.name}, and each pharmacy can be asked once per message. Ask the visitor to send the reservation as a new message.`);
    if ([...message.allowed].some((id) => id !== pharmacy)) return refuse("This message already contacted another pharmacy, which could then receive this reservation. Ask the visitor to send the reservation as a new message.");
    if (message.reserving) return refuse("One reservation per message. Ask the visitor to send the next one as a new message.");
    message.locked = true;
    message.reserving = { id, pharmacy };
    // The pharmacy gives the same letter the same code, so one without a code yet is sent again.
    // Not after the pharmacy changed its key: it could no longer open it.
    if (!kept || (row?.publicKey && row.publicKey !== kept.publicKey)) {
      try {
        kept = { id, pharmacy, letter: await sealLetter({ item: id }, row.publicKey, pharmacy), publicKey: row.publicKey, lostAt: null };
      } catch {
        message.reserving = null;
        return refuse(`${shop.name} did not send what is needed to reserve. Nothing was reserved.`);
      }
      this.#letters.set(`${pharmacy} ${id}`, kept);
    }
    message.reserving.letter = kept.letter;
    this.#changed();
    return { ok: true, pharmacy, item, sly_data: { sealed_reservation: { shop: pharmacy, letter: kept.letter } } };
  }
}

/** The one search of this page, shared by the page and the agents' actions. */
export const search = new PrivateSearch();
