// The private search: the visitor's list, the sealed questions and what came back.
// It lives in memory only. The page reads list, results(), reservations and sent. The agents
// get what status(), seal(), open() and reserve() return, which holds item numbers and never
// a medicine's name, form or id.
import { openAnswer, sealLetter, sealSearch } from "../kit/sealed-search.js";
import { findMedicine } from "../kit/catalogue.js";
import { findPharmacy, PHARMACIES } from "./pharmacies.js";

export const MAX_ITEMS = 4;
const refuse = (reason) => ({ ok: false, reason });
const NOTHING_PICKED = "Nothing is picked in the private panel yet. Ask the visitor to pick a medicine there. Do not ask for its name.";

export class PrivateSearch extends EventTarget {
  #picks = [];
  #secrets = null; // one sealed-search state per pharmacy, for one message
  #sealed = {}; // what is ready to go to each pharmacy, by sly_data key
  #results = null; // pharmacy id -> {answered, asked, at, items}
  #asked = new Set(); // pharmacies contacted in this message
  #reserving = null; // the one reservation sealed in this message
  #shownReservation;
  #now;
  #fetch;

  constructor({ now = Date.now, fetch = (...args) => globalThis.fetch(...args) } = {}) {
    super();
    this.#now = now;
    this.#fetch = fetch;
    this.reservations = [];
    this.sent = []; // {at, pharmacy, points} or {at, pharmacy, letter}, exactly as handed over
  }

  #changed() {
    this.dispatchEvent(new Event("change"));
  }

  // ---- For the page

  get list() {
    return this.#picks.map((id, i) => ({ item: i + 1, ...findMedicine(id) }));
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
    const cleared = this.#results !== null || this.#secrets !== null;
    this.#picks = picks;
    this.#results = null;
    this.#secrets = null;
    this.#sealed = {};
    this.#changed();
    return { ok: true, cleared };
  }

  /** One row per pharmacy, or null before the first search of this list. */
  results() {
    return this.#results && PHARMACIES.map((p) => ({ pharmacy: p.id, name: p.name, ...this.#results.get(p.id) }));
  }

  // ---- What the runtime's trace tells the page about one message

  beginMessage() {
    this.#asked.clear();
    this.#reserving = null;
    this.#secrets = null;
    this.#sealed = {};
  }

  /** The runtime contacted a pharmacy, and handed over these sly_data keys if it got that far. */
  noteAsked(pharmacy, keys = []) {
    this.#asked.add(pharmacy);
    const { sealed_searches: searches, sealed_reservation: reservation } = this.#sealed;
    if (keys.includes("sealed_searches") && searches) this.sent.push({ at: this.#now(), pharmacy, points: searches[pharmacy].points });
    if (keys.includes("sealed_reservation") && reservation) {
      this.sent.push({ at: this.#now(), pharmacy, letter: reservation.letter });
      this.#reserving.sent = true;
    }
    this.#changed();
  }

  /**
   * The message is over. `text` is the chat's private reservation line, if it has one.
   * Returns the pharmacy whose code may have been lost, when the message failed on the way.
   */
  endMessage(text, failed = false) {
    const reserving = this.#reserving;
    this.beginMessage();
    let lost = null;
    if (text && text !== this.#shownReservation) {
      this.#shownReservation = text;
      this.reservations.push({ id: reserving?.id, pharmacy: reserving?.pharmacy, text });
    } else if (failed && reserving?.sent) lost = findPharmacy(reserving.pharmacy);
    this.#changed();
    return lost;
  }

  // ---- For the agents

  status() {
    return {
      ok: true,
      items: this.#picks.length,
      results: this.#results && PHARMACIES.map((p) => this.#row(p, this.#results.get(p.id))),
      reservations: this.reservations.map(({ id, pharmacy }) => ({ item: this.#picks.indexOf(id) + 1 || null, pharmacy, status: "reserved" })),
      pharmacies: PHARMACIES.map(({ id, name, origin }) => ({ pharmacy: id, name, url: `${origin}/` })),
    };
  }

  #row({ id, name }, { answered, items }) {
    return { pharmacy: id, name, answered, ...(answered ? { items: items.map((x) => ({ ...x })) } : {}) };
  }

  /** Seal the list once per pharmacy, so two pharmacies cannot compare what they got. */
  async seal() {
    const picks = this.#picks;
    if (picks.length === 0) return refuse(NOTHING_PICKED);
    const asked = picks.flatMap((id) => [`have:${id}`, `tomorrow:${id}`]);
    const all = await Promise.all(PHARMACIES.map(async ({ id }) => [id, await sealSearch(asked, id)]));
    if (picks !== this.#picks) return refuse("The private list changed just now, so nothing was sealed. Try once more.");
    this.#secrets = new Map(all.map(([id, { state }]) => [id, state]));
    this.#sealed.sealed_searches = Object.fromEntries(all.map(([id, { request }]) => [id, request]));
    return { ok: true, items: picks.length, pharmacies: PHARMACIES.map((p) => p.id), sly_data: { sealed_searches: this.#sealed.sealed_searches } };
  }

  /** Open the pharmacies' sealed answers. Only this page can: it has the one-time secrets. */
  async open(slyData = {}) {
    const [picks, secrets] = [this.#picks, this.#secrets];
    if (!secrets) return refuse("There is no sealed search in this message, or the private list changed since. Seal the search and ask the pharmacies again.");
    const rows = await Promise.all(PHARMACIES.map(async ({ id }) => {
      try {
        const found = new Set(await openAnswer(slyData[`sealed_answer_${id}`], secrets.get(id)));
        const items = picks.map((pick, i) => ({
          item: i + 1,
          availability: found.has(`have:${pick}`) ? "now" : found.has(`tomorrow:${pick}`) ? "tomorrow" : "not_listed",
        }));
        return [id, { answered: true, asked: true, at: this.#now(), items }];
      } catch {
        return [id, { answered: false, asked: this.#asked.has(id), at: this.#now() }]; // no answer, or not a readable one
      }
    }));
    if (picks !== this.#picks) return refuse("The private list changed just now, so these answers no longer fit it. Search again.");
    // A pharmacy left out this time keeps the answer it gave for the same list.
    this.#results = new Map(rows.map(([id, row]) => [id, (!row.answered && !row.asked && this.#results?.get(id)) || row]));
    this.#changed();
    return { ok: true, results: rows.map(([id, row]) => this.#row(findPharmacy(id), row)) };
  }

  /** Seal one item to one pharmacy, which alone can open it. */
  async reserve({ pharmacy, item }) {
    const [picks, shop, id] = [this.#picks, findPharmacy(pharmacy), this.#picks[item - 1]];
    if (picks.length === 0) return refuse(NOTHING_PICKED);
    if (!id) return refuse(`There is no item ${item} in the private panel.`);
    const row = this.#results?.get(pharmacy);
    if (!this.#results) return refuse("There are no results for the current list. Search first, then reserve in the next message.");
    if (!row.answered) return refuse(`${shop.name} has not answered for the current list. Search again first.`);
    if (row.items[item - 1].availability === "not_listed") return refuse(`The last search did not find item ${item} at ${shop.name}.`);
    if (this.#asked.has(pharmacy)) return refuse(`This message already asked ${shop.name}, and each pharmacy can be asked once per message. Ask the visitor to send the reservation as a new message.`);
    if (this.#reserving) return refuse("One reservation per message. Ask the visitor to send the next one as a new message.");
    const reserving = (this.#reserving = { id, pharmacy, sent: false });
    let letter;
    try {
      const response = await this.#fetch(`${shop.origin}/api/key`, { credentials: "omit", cache: "no-store" });
      letter = await sealLetter({ item: id }, (await response.json()).publicKey, pharmacy);
    } catch {
      if (this.#reserving === reserving) this.#reserving = null;
      return refuse(`${shop.name} could not be reached. Nothing was reserved.`);
    }
    if (picks !== this.#picks || this.#reserving !== reserving) return refuse("The private list changed just now. Nothing was reserved.");
    this.#sealed.sealed_reservation = { shop: pharmacy, letter };
    return { ok: true, pharmacy, item, sly_data: { sealed_reservation: this.#sealed.sealed_reservation } };
  }
}

/** The one search of this page, shared by the page and the agents' actions. */
export const search = new PrivateSearch();
