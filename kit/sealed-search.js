// Sealed search: ask a shop "do you have any of these?" without telling it what "these" are.
//
// A private set intersection over X25519, using only Web Crypto. It runs unchanged in
// browsers, Node.js 22+ and Workers, and has no dependencies.
//
//   patient's page                          pharmacy's server
//   sealSearch(items)   -- a·H(x) -------->  answerSearch(request, stock)
//   openAnswer(answer)  <-- b·a·H(x), b·H(y) --
//
// Both sides multiply by their own one-time secret, in either order, and reach the same
// point only for an item they share. The page alone has `a`, so only the page can compare.
//
// The pharmacy learns that somebody asked. The patient learns which of their own items the
// pharmacy listed. Both messages always have the same size, so neither shows a count.
//
// Limits: the patient can still ask about any item, SEARCH_SIZE at a time, so a server must
// also limit how often it answers. The time an answer takes can hint at how many items are
// listed, not at which. A pharmacy can lie about its stock. The construction is
// the classic Diffie-Hellman set intersection, but this code has had no outside review.

export const SEARCH_SIZE = 8;
export const STOCK_SIZE = 64;
const LETTER_BYTES = 512;
const VERSION = 1;

const P = (1n << 255n) - 19n;
const CURVE_A = 486662n;
const PKCS8_X25519 = Uint8Array.from([48, 46, 2, 1, 0, 48, 5, 6, 3, 43, 101, 110, 4, 34, 4, 32]);
const BASE_POINT = new Uint8Array(32).fill(9, 0, 1);
const PAD = "pad:";
const utf8 = new TextEncoder();

const random = (length) => crypto.getRandomValues(new Uint8Array(length));
const toBase64 = (bytes) => btoa(String.fromCharCode(...bytes));

function fromBase64(text, length) {
  if (typeof text !== "string" || text.length > 4 * Math.ceil(length / 3)) throw new TypeError("Bad sealed data.");
  let bytes;
  try {
    bytes = Uint8Array.from(atob(text), (c) => c.charCodeAt(0));
  } catch {
    throw new TypeError("Bad sealed data.");
  }
  if (bytes.length !== length) throw new TypeError("Bad sealed data.");
  return bytes;
}

/** True when the 32 bytes are the x coordinate of a point on Curve25519, not on its twist. */
function isOnCurve(bytes) {
  let u = 0n;
  for (let i = 31; i >= 0; i -= 1) u = (u << 8n) | BigInt(bytes[i]);
  if (u >= P) return false;
  // On the curve, y² is a square: y² to the power (P - 1) / 2 is 1. That power is 2^254 - 10, so
  // square 254 times and compare with y² to the 10th.
  const y2 = (((u * u + CURVE_A * u + 1n) % P) * u) % P;
  let power = y2;
  for (let i = 0; i < 254; i += 1) power = (power * power) % P;
  return y2 !== 0n && power === y2 ** 10n % P;
}

/** Hash an item to a point nobody knows the logarithm of. The shop's name keeps shops apart. */
async function hashToPoint(shop, item) {
  for (let attempt = 0; ; attempt += 1) {
    const input = utf8.encode(JSON.stringify(["sealed-search", VERSION, shop, item, attempt]));
    const point = new Uint8Array(await crypto.subtle.digest("SHA-256", input));
    point[31] &= 127;
    if (isOnCurve(point)) return point;
  }
}

function newSecret() {
  const key = new Uint8Array(48);
  key.set(PKCS8_X25519);
  key.set(random(32), 16);
  return crypto.subtle.importKey("pkcs8", key, "X25519", false, ["deriveBits"]);
}

async function multiply(point, secret) {
  try {
    const key = await crypto.subtle.importKey("raw", point, "X25519", true, []);
    return new Uint8Array(await crypto.subtle.deriveBits({ name: "X25519", public: key }, secret, 256));
  } catch {
    throw new TypeError("Bad sealed data."); // Web Crypto refuses points of low order
  }
}

/** The different items of a list, which must fit `size`. */
function distinct(items, size) {
  const list = [...new Set(items)];
  if (list.some((x) => typeof x !== "string" || !x || x.startsWith(PAD))) throw new TypeError("Items must be non-empty strings.");
  if (list.length > size) throw new RangeError(`At most ${size} items.`);
  return list;
}

function shuffled(list) {
  for (let i = list.length - 1; i > 0; i -= 1) {
    const j = Math.floor((crypto.getRandomValues(new Uint32Array(1))[0] / 2 ** 32) * (i + 1));
    [list[i], list[j]] = [list[j], list[i]];
  }
  return list;
}

const sealItems = (shop, items, secret, pointOf = hashToPoint) =>
  Promise.all(items.map(async (item) => toBase64(await multiply(await pointOf(shop, item), secret))));

function readPoints(list, size) {
  if (!Array.isArray(list) || list.length !== size || new Set(list).size !== size) throw new TypeError("Bad sealed data.");
  return list.map((text) => {
    const point = fromBase64(text, 32);
    if (!isOnCurve(point)) throw new TypeError("Bad sealed data.");
    return point;
  });
}

/**
 * Patient's page: seal up to SEARCH_SIZE items for one shop. Send `request`. Keep `state`
 * in memory only: it holds the items and the one-time secret. Seal again for each shop.
 */
export async function sealSearch(items, shop) {
  const secret = await newSecret();
  const order = distinct(items, SEARCH_SIZE);
  while (order.length < SEARCH_SIZE) order.push(PAD + toBase64(random(24)));
  shuffled(order);
  return { request: { v: VERSION, points: await sealItems(shop, order, secret) }, state: { shop, secret, order } };
}

/** hashToPoint for the listed items, which stay the same. Its time depends on the item. */
const listedPoints = new Map();
function listedPoint(shop, item) {
  const key = JSON.stringify([shop, item]);
  if (!listedPoints.has(key)) listedPoints.set(key, hashToPoint(shop, item));
  return listedPoints.get(key);
}

/** A point like a sealed item's, that matches nothing. Much cheaper than sealing a random item. */
const decoy = async () => toBase64(await multiply(BASE_POINT, await newSecret()));

/** Shop's server: answer a sealed request from up to STOCK_SIZE listed items. */
export async function answerSearch(request, stock, shop) {
  if (request?.v !== VERSION) throw new TypeError("Bad sealed data.");
  const asked = readPoints(request.points, SEARCH_SIZE);
  const items = distinct(stock, STOCK_SIZE);
  const secret = await newSecret();
  const twice = await Promise.all(asked.map(async (point) => toBase64(await multiply(point, secret))));
  const decoys = await Promise.all(Array.from({ length: STOCK_SIZE - items.length }, decoy));
  return { v: VERSION, twice, listed: shuffled([...(await sealItems(shop, items, secret, listedPoint)), ...decoys]) };
}

/** Patient's page: return the items of this search that the shop listed. */
export async function openAnswer(answer, { secret, order }) {
  if (answer?.v !== VERSION) throw new TypeError("Bad sealed data.");
  readPoints(answer.twice, SEARCH_SIZE);
  const listed = await Promise.all(readPoints(answer.listed, STOCK_SIZE).map(async (p) => toBase64(await multiply(p, secret))));
  const shared = new Set(listed);
  return order.filter((item, i) => !item.startsWith(PAD) && shared.has(answer.twice[i]));
}

/** Shop, once: make the key pair patients seal reservations to. Keep `privateKey` on the server. */
export async function newShopKeys() {
  const pair = await crypto.subtle.generateKey("X25519", true, ["deriveBits"]);
  return {
    publicKey: toBase64(new Uint8Array(await crypto.subtle.exportKey("raw", pair.publicKey))),
    privateKey: await crypto.subtle.exportKey("jwk", pair.privateKey),
  };
}

async function letterKey(sharedBits, sender, recipient, shop) {
  const base = await crypto.subtle.importKey("raw", sharedBits, "HKDF", false, ["deriveKey"]);
  const info = utf8.encode(JSON.stringify(["sealed-letter", VERSION, shop, sender, recipient]));
  return crypto.subtle.deriveKey({ name: "HKDF", hash: "SHA-256", salt: new Uint8Array(32), info }, base,
    { name: "AES-GCM", length: 256 }, false, ["encrypt", "decrypt"]);
}

/** Patient's page: seal a small JSON value so that only this shop can read it. */
export async function sealLetter(value, publicKey, shop) {
  const body = utf8.encode(JSON.stringify(value));
  if (body.length > LETTER_BYTES - 2) throw new RangeError("The letter is too long.");
  const plain = new Uint8Array(LETTER_BYTES); // a fixed size, so the length says nothing
  new DataView(plain.buffer).setUint16(0, body.length);
  plain.set(body, 2);
  const pair = await crypto.subtle.generateKey("X25519", false, ["deriveBits"]);
  const from = toBase64(new Uint8Array(await crypto.subtle.exportKey("raw", pair.publicKey)));
  const key = await letterKey(await multiply(fromBase64(publicKey, 32), pair.privateKey), from, publicKey, shop);
  const iv = random(12);
  const sealed = new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv }, key, plain));
  return { v: VERSION, from, iv: toBase64(iv), sealed: toBase64(sealed) };
}

/** Shop's server: open a letter sealed to this shop. Throws when it was not, or was changed. */
export async function openLetter(letter, { publicKey, privateKey }, shop) {
  if (letter?.v !== VERSION) throw new TypeError("Bad sealed data.");
  const secret = await crypto.subtle.importKey("jwk", privateKey, "X25519", false, ["deriveBits"]);
  const key = await letterKey(await multiply(fromBase64(letter.from, 32), secret), letter.from, publicKey, shop);
  let plain;
  try {
    plain = new Uint8Array(await crypto.subtle.decrypt({ name: "AES-GCM", iv: fromBase64(letter.iv, 12) }, key,
      fromBase64(letter.sealed, LETTER_BYTES + 16)));
  } catch {
    throw new TypeError("Bad sealed data.");
  }
  const length = new DataView(plain.buffer).getUint16(0);
  if (length > LETTER_BYTES - 2) throw new TypeError("Bad sealed data.");
  try {
    return JSON.parse(new TextDecoder().decode(plain.subarray(2, 2 + length)));
  } catch {
    throw new TypeError("Bad sealed data."); // anyone can seal anything to a public key
  }
}
