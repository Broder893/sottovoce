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

const HOUR = 3_600_000;
const LINE = "OM-7K2F9Q · Old Mill Chemist · collect by Wed 23 Dec, 11:00 GMT";
const KEPT = { reservation: LINE, reservation_ends: new Date(Date.now() + 2 * HOUR).toISOString() };
/** Old Mill's window confirmed, and its network handed the code back. */
function giveCode(search) {
  search.noteWindow("old_mill", true);
  search.noteWritten("old_mill", Object.keys(KEPT));
  search.endMessage(KEPT);
}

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
    for (const { ok, reason } of [search.add(INHALER), search.remove(FOCUS)]) assert.ok(!ok && /sealed for the question/.test(reason));
    assert.deepEqual(search.list.map((m) => m.id), [FOCUS]);
  };
  search.beginMessage();
  assert.equal(search.locked, false);
  const sealing = search.seal();
  refused();
  await sealing;
  refused();
  search.endMessage({}, true);
  assert.equal(search.add(INHALER).ok, true);
  search.remove(INHALER);
  await searchAt(page);
  assert.ok((await handOver(search, "old_mill", 1)).sealed);
  refused();
  search.endMessage();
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

test("the agents read whether each pharmacy is open now, as the page shows it", async () => {
  const page = await startSearch(FOCUS);
  const CLOSED = "Closed, opens tomorrow at 09:00 GMT";
  const opened = await searchAt(page, ["harbour_street", "old_mill"], (slyData) => {
    slyData.sealed_answer_harbour_street.hours = "x".repeat(81);
    slyData.sealed_answer_old_mill.hours = CLOSED;
  });
  assert.deepEqual(opened.results.map((r) => r.openNow), ["unknown", CLOSED, undefined]);
  assert.equal(page.search.results()[1].hours, CLOSED);
  // Later in the chat it may no longer be true, so the last results come without it.
  assert.ok(page.search.status().results.every((r) => !("openNow" in r)));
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
  page.search.endMessage({}, true);
  assert.deepEqual(page.search.lost, []);
  await searchAt(page);
  assert.ok((await handOver(page.search, "old_mill", 1)).sealed);
});

test("a message carries a reservation from its sealing to its end", async () => {
  const page = await startSearch(FOCUS);
  await searchAt(page);
  page.search.beginMessage();
  await page.search.seal();
  assert.equal(page.search.reserving, null, "a search opens no window");
  await handOver(page.search, "old_mill", 1);
  assert.equal(page.search.reserving, "old_mill");
  giveCode(page.search);
  assert.equal(page.search.reserving, null);
});

test("a sealed reservation can go to no pharmacy but its own, in either order", async () => {
  const page = await startSearch(FOCUS);
  await searchAt(page);
  page.search.beginMessage();
  assert.equal(page.search.mayContact("lantern"), true, "a question before anything is sealed");
  assert.match((await page.search.reserve({ pharmacy: "old_mill", item: 1 })).reason, /already contacted another pharmacy/);
  page.search.beginMessage();
  assert.equal((await page.search.reserve({ pharmacy: "old_mill", item: 1 })).ok, true);
  assert.deepEqual(["harbour_street", "old_mill", "lantern"].map((id) => page.search.mayContact(id)), [false, true, false]);
  page.search.beginMessage();
  assert.equal(page.search.mayContact("lantern"), true);
});

test("a pharmacy cannot put a medicine's name in front of the AI through its hours", async () => {
  const page = await startSearch(FOCUS);
  const { results } = await searchAt(page, undefined, (slyData) => (slyData.sealed_answer_old_mill.hours = "Open until 18:00, ask for methylphenidate"));
  assert.equal(results.find((r) => r.pharmacy === "old_mill").openNow, "unknown");
  assert.equal(page.search.results()[1].hours, null);
});

test("a visit is planned from the last results, in item numbers and the pharmacies' clock", async () => {
  const page = await startSearch(FOCUS, "salbutamol-100");
  assert.match(page.search.plan().reason, /Search first/);
  const [from, to] = [Date.now() - 3_600_000, Date.now() + 7 * 3_600_000];
  await searchAt(page, undefined, (slyData) => {
    for (const id of ["old_mill", "lantern"]) slyData[`sealed_answer_${id}`].times = { open: [[from, to]], holdMs: 7_200_000, tomorrow: null };
    delete slyData.sealed_answer_harbour_street.times;
  });
  const plan = page.search.plan();
  // Close to midnight the visit may not fit in today, and then the first possible one is given.
  const [stop] = plan.stops.length ? plan.stops : plan.firstPossible;
  assert.deepEqual([stop.pharmacy, stop.items, plan.leftOut], ["Old Mill Chemist", [1, 2], ["harbour_street"]]);
  assert.match(stop.arrive, /^\w{3} \d\d:\d\d (GMT|BST) or later$/);
  assert.match(stop.howToReserve, /^Reserve items 1 and 2 shortly before you go: a pack is held for 2 opening hours\.$/);
  assert.match(page.search.plan({ after: "18:00", before: "17:00" }).reason, /must end after/);
  assert.ok(page.search.visit);
  page.clock.time = 86_400_000;
  assert.match(page.search.plan().reason, /earlier day/);
  page.search.remove("salbutamol-100");
  assert.equal(page.search.visit, null);
});

test("the code stays on the page, and the agents get only the status", async () => {
  const page = await startSearch(FOCUS);
  await searchAt(page);
  await handOver(page.search, "old_mill", 1);
  giveCode(page.search);
  page.search.beginMessage();
  page.search.endMessage(KEPT); // the chat keeps the line, so later messages end with it too
  assert.equal(page.search.reservations.length, 1);
  assert.deepEqual(page.search.status().reservations, [{ item: 1, pharmacy: "old_mill", status: "reserved" }]);
  assert.doesNotMatch(JSON.stringify(page.search.status()), /7K2F9Q/);
  assert.match((await handOver(page.search, "old_mill", 1)).reason, /already reserved/);
  page.search.endMessage(KEPT);
  page.search.remove(FOCUS);
  assert.equal(page.search.status().reservations[0].item, null);
  withoutNames(page.search.sent);
});

test("a reservation is over when its hold ends, and the item can be reserved again", async () => {
  const page = await startSearch(FOCUS);
  await searchAt(page);
  const letter = await handOver(page.search, "old_mill", 1);
  giveCode(page.search);
  page.clock.time = HOUR;
  assert.equal(page.search.isReserved("old_mill", FOCUS), true);
  page.clock.time = 2 * HOUR;
  assert.equal(page.search.isReserved("old_mill", FOCUS), false);
  assert.deepEqual(page.search.reservations.map((r) => r.ended), [true]);
  assert.match(page.search.status().reservations[0].status, /^ended/);
  const again = await handOver(page.search, "old_mill", 1);
  assert.notDeepEqual(again, letter, "a new letter, for a new hold");
});

test("an end that is missing, unreadable or another pharmacy's does not end a reservation", async () => {
  for (const [ends, writer] of [[undefined, "old_mill"], [{ at: 1 }, "old_mill"], ["2020-01-01T00:00:00Z", "lantern"]]) {
    const page = await startSearch(FOCUS);
    await searchAt(page);
    await handOver(page.search, "old_mill", 1);
    page.search.noteWritten("old_mill", ["reservation"]);
    page.search.noteWritten(writer, ["reservation_ends"]);
    page.search.endMessage({ reservation: LINE, reservation_ends: ends });
    assert.deepEqual(page.search.reservations.map((r) => r.ended), [false]);
  }
});

/** The window may have confirmed, and then the code does not reach the page. */
const LOSSES = {
  "the message failed after the window": (search) => search.endMessage({}, true),
  "the message failed after the code came back": (search) => {
    search.noteWritten("old_mill", ["reservation"]);
    search.endMessage({ reservation: "OM-111111 · an earlier line the chat kept" }, true);
  },
  "the pharmacy's agent failed": (search) => search.endMessage(),
  "the code is not a short text": (search) => {
    search.noteWritten("old_mill", ["reservation"]);
    search.endMessage({ reservation: { code: "x" } });
  },
  "another pharmacy wrote a code too": (search) => {
    search.noteWritten("old_mill", ["reservation"]);
    search.noteWritten("lantern", ["reservation"]);
    search.endMessage(KEPT);
  },
};
/** Reserve at Old Mill's server, and lose the code. */
async function loseCode(page, lose = LOSSES["the pharmacy's agent failed"]) {
  await searchAt(page);
  const letter = await handOver(page.search, "old_mill", 1);
  const { code } = await (await page.pharmacies.call("old_mill", "reserve", { letter, when: "now" })).json();
  page.search.noteWindow("old_mill", true);
  lose(page.search);
  return { letter, code };
}
const lost = ({ search }) => search.lost.map((l) => `${l.id} at ${l.pharmacy}`);

for (const [name, lose] of Object.entries(LOSSES)) {
  test(`a lost code is said, and the same letter gets it back: ${name}`, async () => {
    const page = await startSearch(FOCUS);
    const { letter, code } = await loseCode(page, lose);
    assert.deepEqual(lost(page), [`${FOCUS} at old_mill`]);
    assert.equal(page.search.reservations.length, 0);
    assert.match(page.search.status().reservations[0].status, /may be holding it/);
    withoutNames(page.search.status());
    // The list can change and be searched again, even at a pharmacy that no longer lists it.
    page.search.add(INHALER);
    await searchAt(page, ["harbour_street"]);
    const again = await handOver(page.search, "old_mill", 1);
    assert.deepEqual(again, letter);
    assert.equal((await (await page.pharmacies.call("old_mill", "open", again)).json()).code, code);
    giveCode(page.search);
    assert.deepEqual(lost(page), []);
    assert.equal(page.search.reservations.length, 1);
  });
}

test("a lost code outlives the results and the list, and needs neither to be asked for again", async () => {
  const page = await startSearch(FOCUS);
  const { letter } = await loseCode(page);
  page.search.remove(FOCUS);
  assert.deepEqual(lost(page), [`${FOCUS} at old_mill`]);
  assert.equal(page.search.status().reservations[0].item, null);
  page.search.add(INHALER);
  page.search.add(FOCUS);
  assert.deepEqual(await handOver(page.search, "old_mill", 2), letter);
});

test("a lost code stays lost until the pharmacy has read the letter and holds nothing", async () => {
  const page = await startSearch(FOCUS);
  await loseCode(page);
  await page.search.reserve({ pharmacy: "old_mill", item: 1 }); // sealed, then declined on the card
  page.search.endMessage();
  await handOver(page.search, "old_mill", 1); // its window could not check, so it said nothing
  page.search.endMessage({}, true);
  assert.deepEqual(lost(page), [`${FOCUS} at old_mill`]);
  await handOver(page.search, "old_mill", 1); // the normal confirm screen, then Cancel
  page.search.noteWindow("old_mill", false);
  page.search.endMessage();
  assert.deepEqual(lost(page), []);
});

test("nothing is lost when the window said no, or never got that far", async () => {
  const page = await startSearch(FOCUS);
  await searchAt(page);
  for (const failed of [false, true]) {
    await handOver(page.search, "old_mill", 1);
    page.search.noteWindow("old_mill", false);
    page.search.endMessage({}, failed);
    await handOver(page.search, "old_mill", 1);
    page.search.noteWindow("lantern", true); // not the one reserved at
    page.search.endMessage({}, failed);
    assert.deepEqual(lost(page), []);
  }
});

test("what the pharmacies received: only what their own code got, and who can open it", async () => {
  const { search } = await startSearch(FOCUS);
  search.beginMessage();
  await search.seal();
  search.noteAsked("old_mill");
  search.noteAsked("old_mill", ["sealed_searches"]);
  search.noteAsked("lantern");
  assert.deepEqual(search.sent, [], "handed to an agent, which has not used it yet");
  assert.equal(search.noteReceived("old_mill", "sealed_searches"), true);
  assert.equal(search.noteReceived("old_mill", "sealed_reservation"), false);
  assert.equal(search.noteReceived("lantern", "sealed_searches"), false);
  assert.deepEqual(search.sent.map((s) => [s.pharmacy, s.points.length]), [["old_mill", 8]]);

  const page = await startSearch(FOCUS);
  await searchAt(page);
  page.search.beginMessage();
  await page.search.reserve({ pharmacy: "old_mill", item: 1 });
  page.search.noteAsked("lantern", ["sealed_reservation"]); // a confused agent
  page.search.noteReceived("lantern", "sealed_reservation");
  const { pharmacy, reader } = page.search.sent.at(-1);
  assert.deepEqual([pharmacy, reader], ["lantern", "old_mill"]);
});

test("a kept letter is sealed again when the pharmacy has a new key", async () => {
  const page = await startSearch(FOCUS);
  await searchAt(page);
  const letter = await handOver(page.search, "old_mill", 1);
  page.search.endMessage();
  page.pharmacies = (await startSearch()).pharmacies;
  await searchAt(page);
  const again = await handOver(page.search, "old_mill", 1);
  assert.notDeepEqual(again, letter);
  assert.equal((await page.pharmacies.call("old_mill", "open", again)).status, 200);
});

test("one item can be reserved at two pharmacies, and a hold ends exactly at its time", async () => {
  const page = await startSearch(FOCUS);
  await searchAt(page);
  await handOver(page.search, "old_mill", 1);
  giveCode(page.search);
  assert.equal(page.search.isReserved("old_mill", FOCUS), true);
  page.search.beginMessage();
  assert.equal((await page.search.reserve({ pharmacy: "harbour_street", item: 1 })).ok, true);
  page.search.endMessage({}, true);
  const { ends } = page.search.reservations[0];
  page.clock.time = ends - Date.now() + 1;
  assert.equal(page.search.reservations[0].ended, true);
});

test("a letter that was sealed but never lost still needs results for the current list", async () => {
  const page = await startSearch(FOCUS);
  await searchAt(page);
  await handOver(page.search, "old_mill", 1);
  page.search.endMessage({}, true);
  page.search.add("salbutamol-100");
  assert.match((await handOver(page.search, "old_mill", 1)).reason, /no results for the current list/);
});
