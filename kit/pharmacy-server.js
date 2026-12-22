// The pharmacy's own server: the stock and the private key live here, never in the browser.
// It takes a web Request and returns a Response, so the same code runs on Node and Cloudflare.
//
//   POST /api/answer    a sealed search in; a sealed answer out, with the public key that
//                       patients seal reservations to
//   POST /api/open      a sealed reservation in; its medicine out, for the pharmacy's own window,
//                       with the code when this same letter already holds a pack
//   POST /api/reserve   {letter, when}: hold one pack. Returns a code, never the medicine's name
//
// Errors never say which medicine was meant: they can end up in front of a model.
import { answerSearch, newShopKeys, openLetter } from "./sealed-search.js";
import { findMedicine } from "./catalogue.js";
import { collection } from "./pharmacy-site/hours.js";

const MINUTE = 60_000;
const WINDOW_MS = 10 * MINUTE;
const LIMITS = { "/api/answer": 12, "/api/open": 30, "/api/reserve": 10 };
export const MAX_HOLDS = 200;
const MAX_BODY = 4096;
const CODE_LETTERS = "ABCDEFGHJKMNPQRSTUVWXYZ23456789"; // none that look alike

const json = (value, status = 200, headers = {}) =>
  new Response(JSON.stringify(value), {
    status,
    headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store", ...headers },
  });
const refuse = (status, reason, headers) => json({ ok: false, reason }, status, headers);

function newCode(shop) {
  const initials = shop.split("_").map((word) => word[0].toUpperCase()).join("");
  let code = "";
  while (code.length < 6) {
    const [byte] = crypto.getRandomValues(new Uint8Array(1));
    if (byte < 248) code += CODE_LETTERS[byte % 31]; // 248 = 8 * 31, so no letter is favoured
  }
  return `${initials}-${code}`;
}

/** Read at most MAX_BODY bytes, whatever Content-Length says. Returns null when longer. */
async function readBody(request) {
  const chunks = [];
  let size = 0;
  for await (const chunk of request.body ?? []) {
    size += chunk.length;
    if (size > MAX_BODY) return null;
    chunks.push(chunk);
  }
  return new Blob(chunks).text();
}

export class PharmacyServer {
  /**
   * `shop` is the public shop.js: its id, hours and time zone.
   * `storage` needs async get(key) and put(key, value), like a Durable Object's.
   * Run one instance per pharmacy: it orders reservations and counts requests.
   */
  constructor({ shop, stock, storage, now = Date.now }) {
    for (const { id } of stock) if (!findMedicine(id)) throw new Error(`${shop.shop}: ${id} is not in the catalogue.`);
    if (!collection("now", now(), shop)) throw new Error(`${shop.shop} never opens, so it cannot hold anything.`);
    Object.assign(this, { shop, stock, storage, now });
    this.queue = Promise.resolve();
    this.counts = new Map(); // in memory only: addresses are never stored, and go every 10 minutes
    this.windowEnds = 0;
  }

  /** `client` is the visitor's address, used only to limit how often they ask. */
  async handle(request, client) {
    const { pathname, origin } = new URL(request.url);
    if (!Object.hasOwn(LIMITS, pathname)) return refuse(404, "Not found.");
    if (request.method !== "POST") return refuse(405, "Use POST.", { Allow: "POST" });
    // Browsers always send Origin with POST. Another site must go through our bridge and window.
    if (request.headers.get("Origin") !== origin) return refuse(403, "Ask through this pharmacy's own page.");
    if (this.isOverLimit(pathname, client)) return refuse(429, "Too many requests. Try again in 10 minutes.", { "Retry-After": "600" });

    const text = await readBody(request);
    if (text === null) return refuse(413, "The request is too long.");
    let body;
    try {
      body = JSON.parse(text);
    } catch {
      return refuse(400, "The request is not readable.");
    }
    try {
      if (pathname === "/api/answer") return json(await this.answer(body));
      if (pathname === "/api/open") return json(await this.open(body));
      return json(await this.reserve(body));
    } catch (error) {
      if (error instanceof TypeError) return refuse(400, "The request is not readable.");
      throw error;
    }
  }

  isOverLimit(pathname, client) {
    if (this.now() >= this.windowEnds) {
      this.counts.clear();
      this.windowEnds = this.now() + WINDOW_MS;
    }
    const key = `${pathname} ${client}`;
    const count = (this.counts.get(key) ?? 0) + 1;
    this.counts.set(key, count);
    return count > LIMITS[pathname];
  }

  /** Run one at a time, so two patients cannot get the same last pack. */
  inTurn(task) {
    const result = this.queue.then(task);
    this.queue = result.catch(() => {});
    return result;
  }

  /** The key pair, made on first use and kept in storage. */
  keys() {
    this.keysReady ??= this.inTurn(async () => {
      let keys = await this.storage.get("keys");
      if (!keys) await this.storage.put("keys", (keys = await newShopKeys()));
      return keys;
    }).catch((error) => {
      this.keysReady = undefined;
      throw error;
    });
    return this.keysReady;
  }

  async holds() {
    return ((await this.storage.get("holds")) ?? []).filter((h) => h.until > this.now());
  }

  /** "now", "tomorrow" or null for one medicine, after the packs on hold. */
  availability(id, holds) {
    const line = this.stock.find((s) => s.id === id);
    if (!line) return null;
    if (line.now > holds.filter((h) => h.id === id && h.when === "now").length) return "now";
    return line.tomorrow ? "tomorrow" : null;
  }

  /** What a sealed search is compared with: have:<id> or tomorrow:<id>. */
  async listed() {
    const holds = await this.holds();
    return this.stock.flatMap(({ id }) => {
      const when = this.availability(id, holds);
      return when ? [`${when === "now" ? "have" : "tomorrow"}:${id}`] : [];
    });
  }

  async answer(search) {
    const answer = await answerSearch(search, await this.listed(), this.shop.shop);
    return { ...answer, publicKey: (await this.keys()).publicKey };
  }

  async read(letter) {
    const medicine = findMedicine((await openLetter(letter, await this.keys(), this.shop.shop))?.item);
    if (!medicine) throw new TypeError("Bad sealed data.");
    return medicine;
  }

  async open(letter) {
    const { id, name, form } = await this.read(letter);
    const holds = await this.holds();
    // Look for this letter's own hold first: it may be the one that took the last pack.
    const held = holds.find((h) => h.key === letter.from);
    const when = held?.when ?? this.availability(id, holds);
    if (!when) return { ok: false, reason: "It is no longer available here." };
    const until = held?.until ?? this.holdEnd(when);
    return { ok: true, name, form, when, ...(held && { code: held.code }), heldUntil: new Date(until).toISOString() };
  }

  holdEnd(when) {
    return collection(when, this.now(), this.shop).until;
  }

  /** `when` is what the patient saw and agreed to. The same letter twice gets the same code. */
  async reserve(body) {
    const { id } = await this.read(body?.letter);
    const { from: key } = body.letter; // a one-time key, authenticated by the letter's seal
    return this.inTurn(async () => {
      const holds = await this.holds();
      let hold = holds.find((h) => h.key === key);
      if (!hold) {
        const when = this.availability(id, holds);
        if (!when) return { ok: false, reason: "It is no longer available here." };
        if (when !== body.when) return { ok: false, reason: "The availability changed. Check it again before reserving." };
        if (holds.length >= MAX_HOLDS) return { ok: false, reason: "This pharmacy cannot take more reservations right now." };
        hold = { key, id, when, code: newCode(this.shop.shop), until: this.holdEnd(when) };
        await this.storage.put("holds", [...holds, hold]);
      }
      return { ok: true, code: hold.code, when: hold.when, heldUntil: new Date(hold.until).toISOString() };
    });
  }
}
