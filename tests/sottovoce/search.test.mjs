// The private search against the pharmacies' real servers.
import assert from "node:assert/strict";
import test from "node:test";
import { countNames } from "../../sites/sottovoce/app/names.js";
import { PrivateSearch } from "../../sites/sottovoce/app/search.js";
import { handOver, searchAt, startSearch } from "./helpers.mjs";

const [FOCUS, INHALER, SUGAR, PATCH] = ["methylphenidate-18", "salbutamol-100", "metformin-500", "estradiol-patch-50"];
const found = (opened, pharmacy) => opened.results.find((r) => r.pharmacy === pharmacy).items?.map((i) => i.availability);
const withoutNames = (value) => {
  const text = JSON.stringify(value);
  assert.equal(countNames(text), 0, text);
  assert.doesNotMatch(text, /tablets|inhaler|patches|prolonged/i);
};

const LINE = "OM-7K2F9Q · Old Mill Chemist · collect by Wed 23 Dec, 11:00 GMT";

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

test("the list is locked from the sealing until the message ends", async () => {
  const page = await startSearch(FOCUS);
  const { search } = page;
  const refused = () => {
    for (const { ok, reason } of [search.add(INHALER), search.remove(FOCUS)]) assert.ok(!ok && /sealed for the message/.test(reason));
    assert.deepEqual(search.list.map((m) => m.id), [FOCUS]);
  };
  search.beginMessage();
  assert.equal(search.locked, false);
  const sealing = search.seal();
  refused();
  await sealing;
  refused();
  search.endMessage(undefined, true);
  assert.equal(search.add(INHALER).ok, true);
  search.remove(INHALER);
  await searchAt(page);
  assert.ok((await handOver(search, "old_mill", 1)).sealed);
  refused();
  search.endMessage(undefined);
  assert.equal(search.remove(FOCUS).ok, true);
});

test("sealing twice in one message keeps what the pharmacies already got", async () => {
  const { search } = await startSearch(FOCUS);
  const [first, second] = [await search.seal(), await search.seal()];
  assert.deepEqual(first, second);
});

test("no answer, a refusal and garbage all count as no answer", async () => {
  const page = await startSearch(FOCUS);
  const opened = await searchAt(page, undefined, (slyData) => {
    slyData.sealed_answer_harbour_street = { ok: false, reason: "Too many requests." };
    slyData.sealed_answer_old_mill = { points: ["AAAA"], stock: "x" };
    slyData.sealed_answer_lantern = null;
  });
  assert.deepEqual(opened.results.map((r) => [r.answered, r.items]), [[false, undefined], [false, undefined], [false, undefined]]);
  assert.deepEqual(page.search.results().map((r) => r.asked), [true, true, true]);
});

test("a pharmacy cannot answer for another", async () => {
  const page = await startSearch(FOCUS);
  const opened = await searchAt(page, ["harbour_street", "old_mill"], (slyData) => {
    page.search.noteWritten("old_mill", ["sealed_answer_harbour_street", "sealed_answer_lantern"]);
    slyData.sealed_answer_lantern = slyData.sealed_answer_harbour_street;
  });
  assert.deepEqual(opened.results.map((r) => r.answered), [false, true, false]);
  assert.deepEqual(page.search.results().map((r) => r.asked), [true, true, false]);
});

test("the pharmacy's opening hours are shown only when they are a short text", async () => {
  const page = await startSearch(FOCUS);
  await searchAt(page, undefined, (slyData) => {
    slyData.sealed_answer_harbour_street.hours = { html: "<b>" };
    slyData.sealed_answer_lantern.hours = "x".repeat(81);
  });
  const [harbour, mill, lantern] = page.search.results().map((r) => r.hours);
  assert.deepEqual([harbour, lantern], [null, null]);
  assert.match(mill, /^(Open|Closed)/);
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

test("without a usable public key nothing is reserved, and the visitor can try again", async () => {
  const page = await startSearch(FOCUS);
  await searchAt(page, undefined, (slyData) => (slyData.sealed_answer_old_mill.publicKey = "AAAA"));
  assert.match((await handOver(page.search, "old_mill", 1)).reason, /Nothing was reserved/);
  assert.equal(page.search.endMessage(undefined, true), null);
  await searchAt(page);
  assert.ok((await handOver(page.search, "old_mill", 1)).sealed);
});

test("the code stays on the page, and the agents get only the status", async () => {
  const page = await startSearch(FOCUS);
  await searchAt(page);
  await handOver(page.search, "old_mill", 1);
  page.search.noteWindow("old_mill", true);
  page.search.noteWritten("old_mill", ["reservation"]);
  assert.equal(page.search.endMessage(LINE), null);
  page.search.beginMessage();
  page.search.endMessage(LINE); // the chat keeps the line, so later messages end with it too
  assert.equal(page.search.reservations.length, 1);
  assert.deepEqual(page.search.status().reservations, [{ item: 1, pharmacy: "old_mill", status: "reserved" }]);
  assert.doesNotMatch(JSON.stringify(page.search.status()), /7K2F9Q/);
  assert.match((await handOver(page.search, "old_mill", 1)).reason, /already reserved/);
  page.search.endMessage(LINE);
  page.search.remove(FOCUS);
  assert.equal(page.search.status().reservations[0].item, null);
  withoutNames(page.search.sent);
});

/** The message fails after the letter went out, in one of the ways the page can see. */
const FAILURES = {
  "the whole message failed": (search) => search.endMessage(undefined, true),
  "the message failed after the code came back": (search) => {
    search.noteWritten("old_mill", ["reservation"]);
    return search.endMessage("OM-111111 · an earlier line the chat kept", true);
  },
  "the pharmacy's agent failed": (search) => {
    search.noteWindow("old_mill", true);
    search.noteFailed("old_mill");
    return search.endMessage(undefined);
  },
  "the code is not a short text": (search) => {
    search.noteWindow("old_mill", true);
    search.noteWritten("old_mill", ["reservation"]);
    return search.endMessage({ code: "x" });
  },
  "another pharmacy wrote a code too": (search) => {
    search.noteWindow("old_mill", true);
    search.noteWritten("old_mill", ["reservation"]);
    search.noteWritten("lantern", ["reservation"]);
    return search.endMessage(LINE);
  },
};
for (const [name, fail] of Object.entries(FAILURES)) {
  test(`a lost code is said, and the same letter gets it back: ${name}`, async () => {
    const page = await startSearch(FOCUS);
    await searchAt(page);
    const letter = await handOver(page.search, "old_mill", 1);
    const { code } = await (await page.pharmacies.call("old_mill", "reserve", { letter, when: "now" })).json();
    assert.equal(fail(page.search)?.id, "old_mill");
    assert.equal(page.search.isUnsure("old_mill", FOCUS), true);
    assert.equal(page.search.reservations.length, 0);
    assert.match(page.search.status().reservations[0].status, /may be holding it/);
    // The list can change and be searched again, even at a pharmacy that no longer lists it.
    page.search.add(INHALER);
    await searchAt(page, ["harbour_street"]);
    const again = await handOver(page.search, "old_mill", 1);
    assert.deepEqual(again, letter);
    assert.equal((await (await page.pharmacies.call("old_mill", "open", again)).json()).code, code);
    page.search.noteWindow("old_mill", true);
    page.search.noteWritten("old_mill", ["reservation"]);
    assert.equal(page.search.endMessage(LINE), null);
    assert.equal(page.search.isUnsure("old_mill", FOCUS), false);
    assert.equal(page.search.reservations.length, 1);
  });
}

test("a no in the pharmacy's window is not a lost code, whatever fails next", async () => {
  const page = await startSearch(FOCUS);
  await searchAt(page);
  for (const failed of [false, true]) {
    await handOver(page.search, "old_mill", 1);
    page.search.noteWindow("old_mill", false);
    if (failed) page.search.noteFailed("old_mill");
    assert.equal(page.search.endMessage(undefined, failed), null);
  }
  await page.search.reserve({ pharmacy: "old_mill", item: 1 }); // sealed, then declined on the card
  assert.equal(page.search.endMessage(undefined, true), null);
  assert.equal(page.search.isUnsure("old_mill", FOCUS), false);
});

test("a kept letter is sealed again when the pharmacy has a new key", async () => {
  const page = await startSearch(FOCUS);
  await searchAt(page);
  const letter = await handOver(page.search, "old_mill", 1);
  page.search.endMessage(undefined);
  page.pharmacies = (await startSearch()).pharmacies;
  await searchAt(page);
  const again = await handOver(page.search, "old_mill", 1);
  assert.notDeepEqual(again, letter);
  assert.equal((await page.pharmacies.call("old_mill", "open", again)).status, 200);
});
