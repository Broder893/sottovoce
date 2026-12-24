import assert from "node:assert/strict";
import test from "node:test";
import {
  answerSearch, newShopKeys, openAnswer, openLetter, SEARCH_SIZE, sealLetter, sealSearch, STOCK_SIZE,
} from "../sealed-search.js";

const catalogue = Array.from({ length: 120 }, (_, i) => `have:item-${i}`);
const pick = (count) => catalogue.map((item) => [Math.random(), item]).sort(([a], [b]) => a - b).slice(0, count).map(([, item]) => item);
const ask = async (items, stock, shop = "old_mill") => {
  const { request, state } = await sealSearch(items, shop);
  return openAnswer(await answerSearch(request, stock, shop), state);
};
const u = (value) => btoa(String.fromCharCode(...Array.from({ length: 32 }, (_, i) => Number((value >> BigInt(8 * i)) & 255n))));

test("random searches find exactly the shared items, at every size", async () => {
  for (let round = 0; round < 60; round += 1) {
    const items = pick(round % (SEARCH_SIZE + 1));
    const stock = pick((round * 11) % (STOCK_SIZE + 1));
    assert.deepEqual((await ask(items, stock)).sort(), items.filter((x) => stock.includes(x)).sort());
  }
});

test("neither message shows how many items there are", async () => {
  const size = (value) => JSON.stringify(value).length;
  const one = await sealSearch(["have:a"], "old_mill");
  const full = await sealSearch(pick(SEARCH_SIZE), "old_mill");
  assert.equal(size(one.request), size(full.request));
  assert.equal(size(await answerSearch(one.request, [], "old_mill")), size(await answerSearch(one.request, pick(STOCK_SIZE), "old_mill")));
});

test("two requests for the same item share no point", async () => {
  const points = [];
  for (const shop of ["old_mill", "old_mill", "lantern"]) points.push(...(await sealSearch(["have:a"], shop)).request.points);
  assert.equal(new Set(points).size, points.length);
});

test("an answer cannot be opened with another search's secret", async () => {
  const mine = await sealSearch(["have:a"], "old_mill");
  const other = await sealSearch(["have:a"], "old_mill");
  assert.deepEqual(await openAnswer(await answerSearch(mine.request, ["have:a"], "old_mill"), other.state), []);
});

test("an answer of another version is refused", async () => {
  const { request, state } = await sealSearch(["have:a"], "old_mill");
  const answer = await answerSearch(request, ["have:a"], "old_mill");
  for (const v of [2, "1", undefined]) await assert.rejects(openAnswer({ ...answer, v }, state), TypeError);
});

test("the listed points are shuffled, so their places do not say what is a decoy", async () => {
  const places = new Set();
  for (let round = 0; round < 12; round += 1) {
    const { request, state } = await sealSearch(["have:a"], "old_mill");
    const { twice, listed } = await answerSearch(request, ["have:a"], "old_mill");
    const found = twice[state.order.indexOf("have:a")];
    const opened = await Promise.all(listed.map(async (point) => {
      const key = await crypto.subtle.importKey("raw", Uint8Array.from(atob(point), (c) => c.charCodeAt(0)), "X25519", true, []);
      return btoa(String.fromCharCode(...new Uint8Array(await crypto.subtle.deriveBits({ name: "X25519", public: key }, state.secret, 256))));
    }));
    assert.ok(opened.includes(found));
    places.add(opened.indexOf(found));
  }
  assert.ok(places.size > 3, `always at ${[...places]}`);
});

test("an answer made for another shop's name matches nothing", async () => {
  const { request, state } = await sealSearch(["have:a"], "old_mill");
  assert.deepEqual(await openAnswer(await answerSearch(request, ["have:a"], "lantern"), state), []);
});

test("a request over the limit, repeated or malformed is refused", async () => {
  await assert.rejects(sealSearch(pick(SEARCH_SIZE + 1), "old_mill"), RangeError);
  await assert.rejects(answerSearch({ v: 1, points: [] }, pick(STOCK_SIZE + 1), "old_mill"));
  const { request } = await sealSearch(["have:a"], "old_mill");
  const swap = (point) => ({ v: 1, points: [point, ...request.points.slice(1)] });
  const p = (1n << 255n) - 19n;
  const bad = [null, {}, { v: 2, points: request.points }, { v: 1, points: "x" }, { v: 1, points: request.points.slice(1) },
    { v: 1, points: Array(SEARCH_SIZE).fill(request.points[0]) }, swap("!!"), swap(""), swap(7), swap("A".repeat(100000)),
    swap(u(0n)), swap(u(1n)), swap(u(p - 1n)), swap(u(p)), swap(u(p + 9n)), swap(u(2n)),
    swap(u(325606250916557431795983626356110631294008115727848805560023387167927233504n)),
    swap(u(39382357235489614581723060781553021112529911719440698176882885853963445705823n))];
  for (const value of bad) await assert.rejects(answerSearch(value, ["have:a"], "old_mill"), TypeError, JSON.stringify(value)?.slice(0, 80));
});

test("a letter opens only at its own shop, unchanged", async () => {
  const [shop, stranger] = [await newShopKeys(), await newShopKeys()];
  const value = { item: "methylphenidate-18", quantity: 1 };
  const letter = await sealLetter(value, shop.publicKey, "old_mill");
  assert.deepEqual(await openLetter(letter, shop, "old_mill"), value);
  await assert.rejects(openLetter(letter, stranger, "old_mill"), TypeError);
  await assert.rejects(openLetter(letter, shop, "lantern"), TypeError);
  const flipped = letter.sealed[0] === "A" ? "B" : "A";
  await assert.rejects(openLetter({ ...letter, sealed: flipped + letter.sealed.slice(1) }, shop, "old_mill"), TypeError);
  assert.equal(JSON.stringify(letter).length, JSON.stringify(await sealLetter({ item: "x" }, shop.publicKey, "old_mill")).length);
  await assert.rejects(openLetter(await sealLetter(undefined, shop.publicKey, "old_mill"), shop, "old_mill"), TypeError, "no JSON inside");
  await assert.rejects(sealLetter({ item: "x".repeat(600) }, shop.publicKey, "old_mill"), RangeError);
});

test("no message contains an item in clear", async () => {
  const keys = await newShopKeys();
  const { request } = await sealSearch(["have:methylphenidate-18"], "old_mill");
  const sent = JSON.stringify([request, await answerSearch(request, ["have:insulin-glargine"], "old_mill"),
    await sealLetter({ item: "methylphenidate-18" }, keys.publicKey, "old_mill")]);
  assert.doesNotMatch(sent, /methylphenidate|insulin/);
});
