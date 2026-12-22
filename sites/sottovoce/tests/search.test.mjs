// The private search against the pharmacies' real servers and stock.
import assert from "node:assert/strict";
import test from "node:test";
import { countNames } from "../app/names.js";
import { PrivateSearch } from "../app/search.js";
import { searchAt, startSearch } from "./helpers.mjs";

const [FOCUS, INHALER, SUGAR, PATCH] = ["methylphenidate-18", "salbutamol-100", "metformin-500", "estradiol-patch-50"];
const found = (opened, pharmacy) => opened.results.find((r) => r.pharmacy === pharmacy).items?.map((i) => i.availability);
const withoutNames = (value) => {
  const text = JSON.stringify(value);
  assert.equal(countNames(text), 0, text);
  assert.doesNotMatch(text, /tablets|inhaler|patches|prolonged/i);
};

test("each pharmacy's answer opens to what its stock says", async () => {
  const page = await startSearch(FOCUS, INHALER, SUGAR, PATCH);
  const opened = await searchAt(page);
  assert.deepEqual(found(opened, "harbour_street"), ["tomorrow", "not_listed", "now", "not_listed"]);
  assert.deepEqual(found(opened, "old_mill"), ["now", "now", "not_listed", "tomorrow"]);
  assert.deepEqual(found(opened, "lantern"), ["not_listed", "tomorrow", "now", "not_listed"]);
  withoutNames(opened);
  withoutNames(page.search.status());
});

test("the pharmacies get 8 points each, whatever was picked, and never the same ones", async () => {
  for (const ids of [[FOCUS], [FOCUS, INHALER, SUGAR, PATCH]]) {
    const page = await startSearch(...ids);
    await searchAt(page);
    assert.deepEqual(page.search.sent.map((s) => s.points.length), [8, 8, 8]);
    assert.equal(new Set(page.search.sent.flatMap((s) => s.points)).size, 24);
    withoutNames(page.search.sent);
  }
});

test("nothing picked: no search", async () => {
  const sealed = await new PrivateSearch().seal();
  assert.equal(sealed.ok, false);
  assert.match(sealed.reason, /Nothing is picked/);
});

test("up to 4 different medicines", () => {
  const search = new PrivateSearch();
  for (const id of [FOCUS, INHALER, SUGAR, PATCH]) assert.equal(search.add(id).ok, true);
  assert.match(search.add("sertraline-50").reason, /up to 4/);
  search.remove(PATCH);
  assert.match(search.add(SUGAR).reason, /already/);
  assert.equal(search.add("no-such-medicine").ok, false);
  assert.deepEqual(search.list.map((m) => [m.item, m.id]), [[1, FOCUS], [2, INHALER], [3, SUGAR]]);
});

test("changing the list clears the results, and says so", async () => {
  const page = await startSearch(FOCUS, INHALER);
  assert.equal(page.search.add(SUGAR).cleared, false);
  await searchAt(page);
  assert.equal(page.search.remove(FOCUS).cleared, true);
  assert.equal(page.search.results(), null);
  assert.equal(page.search.status().results, null);
  assert.match((await page.search.reserve({ pharmacy: "old_mill", item: 1 })).reason, /no results for the current list/);
});

test("answers to an old list are not opened against the new one", async () => {
  const { search, pharmacies } = await startSearch(FOCUS);
  const { sly_data: { sealed_searches: searches } } = await search.seal();
  const slyData = { sealed_answer_old_mill: await pharmacies.answer("old_mill", searches) };
  search.add(INHALER);
  assert.match((await search.open(slyData)).reason, /changed since/);
  assert.equal(search.results(), null);
});

test("a list changed while sealing or opening gives no result", async () => {
  const { search, pharmacies } = await startSearch(FOCUS);
  const sealing = search.seal();
  search.add(INHALER);
  assert.match((await sealing).reason, /changed just now/);
  const { sly_data: { sealed_searches: searches } } = await search.seal();
  const answer = await pharmacies.answer("old_mill", searches);
  const opening = search.open({ sealed_answer_old_mill: answer });
  search.remove(INHALER);
  assert.match((await opening).reason, /changed just now/);
  assert.equal(search.results(), null);
});

test("no answer, a refusal and garbage all count as no answer", async () => {
  const { search } = await startSearch(FOCUS);
  await search.seal();
  const opened = await search.open({
    sealed_answer_harbour_street: { ok: false, reason: "Too many requests." },
    sealed_answer_old_mill: { points: ["AAAA"], stock: "x" },
  });
  assert.deepEqual(opened.results.map((r) => [r.answered, r.items]), [[false, undefined], [false, undefined], [false, undefined]]);
});

test("asking one pharmacy keeps the others' earlier answers on the page", async () => {
  const page = await startSearch(FOCUS);
  await searchAt(page, ["harbour_street"]);
  assert.deepEqual(page.search.results().map((r) => [r.answered, r.asked]), [[true, true], [false, false], [false, false]]);
  await searchAt(page, ["old_mill"]);
  assert.deepEqual(page.search.results().map((r) => r.answered), [true, true, false]);
});

test("a reservation is sealed to one pharmacy, which alone can open it", async () => {
  const page = await startSearch(INHALER, FOCUS);
  await searchAt(page);
  page.search.beginMessage();
  const sealed = await page.search.reserve({ pharmacy: "old_mill", item: 2 });
  assert.equal(sealed.ok, true);
  const { shop, letter } = sealed.sly_data.sealed_reservation;
  assert.equal(shop, "old_mill");
  withoutNames(sealed);
  const opened = await (await page.pharmacies.call("old_mill", "open", letter)).json();
  assert.deepEqual([opened.name, opened.when], ["Methylphenidate", "now"]);
  assert.equal((await page.pharmacies.call("lantern", "open", letter)).status, 400);
});

test("a reservation needs a found item at a pharmacy not yet asked in this message", async () => {
  const page = await startSearch(FOCUS);
  const reserve = async (pharmacy, item) => (await page.search.reserve({ pharmacy, item })).reason;
  assert.match(await reserve("old_mill", 1), /no results/);
  await searchAt(page, ["old_mill", "lantern"]);
  assert.match(await reserve("old_mill", 2), /no item 2/);
  assert.match(await reserve("lantern", 1), /did not find item 1/);
  assert.match(await reserve("harbour_street", 1), /has not answered/);
  page.search.noteAsked("old_mill");
  assert.match(await reserve("old_mill", 1), /new message/);
  page.search.beginMessage();
  assert.equal((await page.search.reserve({ pharmacy: "old_mill", item: 1 })).ok, true);
  assert.match(await reserve("old_mill", 1), /One reservation per message/);
});

test("a pharmacy that cannot be reached can be tried again", async () => {
  const page = await startSearch(FOCUS);
  let down = true;
  const search = new PrivateSearch({ fetch: (url) => (down ? Promise.reject(new TypeError("Failed to fetch")) : page.pharmacies.fetch(url)) });
  search.add(FOCUS);
  await searchAt({ search, pharmacies: page.pharmacies });
  search.beginMessage();
  assert.match((await search.reserve({ pharmacy: "old_mill", item: 1 })).reason, /could not be reached/);
  down = false;
  assert.equal((await search.reserve({ pharmacy: "old_mill", item: 1 })).ok, true);
});

test("the code stays on the page, and the agents get only the status", async () => {
  const page = await startSearch(FOCUS);
  await searchAt(page);
  page.search.beginMessage();
  await page.search.reserve({ pharmacy: "old_mill", item: 1 });
  page.search.noteAsked("old_mill", ["sealed_reservation"]);
  const line = "OM-7K2F9Q · Old Mill Chemist · collect today · held until 16:40 GMT";
  assert.equal(page.search.endMessage(line), null);
  page.search.endMessage(line); // the chat keeps the line, so later messages end with it too
  assert.equal(page.search.reservations.length, 1);
  assert.deepEqual(page.search.status().reservations, [{ item: 1, pharmacy: "old_mill", status: "reserved" }]);
  assert.doesNotMatch(JSON.stringify(page.search.status()), /7K2F9Q/);
  page.search.remove(FOCUS);
  assert.equal(page.search.status().reservations[0].item, null);
  withoutNames(page.search.sent);
});

test("a message that fails after the pharmacy got a reservation says which pharmacy to ask", async () => {
  const page = await startSearch(FOCUS);
  await searchAt(page);
  page.search.beginMessage();
  await page.search.reserve({ pharmacy: "old_mill", item: 1 });
  page.search.noteAsked("old_mill", ["sealed_reservation"]);
  assert.equal(page.search.endMessage(undefined, true).id, "old_mill");
  page.search.beginMessage();
  assert.equal(page.search.endMessage(undefined, true), null);
});
