// Where and when to collect: the page's plan, on invented opening times.
import assert from "node:assert/strict";
import test from "node:test";
import { planVisit, readTimes } from "../../sites/sottovoce/app/plan.js";

const at = (text) => Date.parse(text); // winter: the pharmacies' clock is UTC
const HOLD = 7_200_000;
const NOW = at("2026-12-23T10:00Z"); // a Wednesday
const day = (date, ...ranges) => ranges.map(([from, to]) => [at(`${date}T${from}Z`), at(`${date}T${to}Z`)]);
const early = { open: [...day("2026-12-23", ["09:00", "17:30"]), ...day("2026-12-24", ["09:00", "17:30"])], holdMs: HOLD, tomorrow: { from: at("2026-12-24T09:00Z"), until: at("2026-12-24T11:00Z") } };
const late = { open: [...day("2026-12-23", ["14:00", "23:59"]), ...day("2026-12-24", ["14:00", "23:59"])], holdMs: HOLD, tomorrow: { from: at("2026-12-24T14:00Z"), until: at("2026-12-24T16:00Z") } };
const row = (pharmacy, times, ...found) => ({ pharmacy, name: pharmacy, answered: true, times, items: found.map((availability, i) => ({ item: i + 1, availability })) });
const brief = ({ stops, missing }) => [stops.map((s) => [s.pharmacy, s.items.join("+"), new Date(s.from).toISOString().slice(8, 16)]), missing];

test("one stop beats two, even when two would be earlier", () => {
  const rows = [row("a", early, "now", "not_listed"), row("b", early, "not_listed", "now"), row("c", late, "now", "now")];
  assert.deepEqual(brief(planVisit(rows, [1, 2], {}, NOW)), [[["c", "1+2", "23T14:00"]], []]);
});

test("after 18:00 only the late pharmacy fits, and the hold must not end before the visit", () => {
  const rows = [row("a", early, "now", "now"), row("c", late, "now", "now")];
  const { stops } = planVisit(rows, [1, 2], { after: "18:00" }, NOW);
  assert.deepEqual(brief({ stops, missing: [] }), [[["c", "1+2", "23T18:00"]], []]);
  assert.equal(stops[0].reserveFrom, at("2026-12-23T16:30Z")); // 2 opening hours, minus half an hour for being late
  assert.equal(planVisit(rows, [1, 2], { before: "12:00" }, NOW).stops[0].reserveFrom, null);
});

test("two stops when nobody has both, and what nobody has is missing", () => {
  const rows = [row("a", early, "now", "not_listed", "not_listed"), row("c", late, "not_listed", "now", "not_listed")];
  assert.deepEqual(brief(planVisit(rows, [1, 2, 3], {}, NOW)), [[["a", "1", "23T10:00"], ["c", "2", "23T14:00"]], [3]]);
});

test("an item for tomorrow waits for the first opening, and for no longer than its hold", () => {
  const rows = [row("a", early, "tomorrow", "now")];
  assert.deepEqual(brief(planVisit(rows, [1, 2], {}, NOW)), [[["a", "2", "23T10:00"]], [1]]);
  const tomorrow = planVisit(rows, [1, 2], { day: "tomorrow" }, NOW).stops[0];
  assert.deepEqual([tomorrow.items, tomorrow.from, tomorrow.to], [[1, 2], at("2026-12-24T09:00Z"), at("2026-12-24T11:00Z")]);
  assert.deepEqual(brief(planVisit(rows, [1], { day: "tomorrow", after: "12:00" }, NOW))[1], [1]);
});

test("when nothing fits, it gives the first visit that would", () => {
  const plan = planVisit([row("a", early, "now")], [1], { after: "20:00" }, NOW);
  assert.deepEqual([plan.stops, brief(plan.nearest)], [[], [[["a", "1", "23T10:00"]], []]]);
  assert.deepEqual(brief(planVisit([row("a", early, "not_listed")], [1], {}, NOW).nearest), [[], [1]]);
});

test("a pharmacy without times is left out, and summer time is the pharmacies' clock", () => {
  assert.deepEqual(planVisit([row("a", null, "now")], [1], {}, NOW).stops, []);
  const summer = { open: [[at("2027-07-07T13:00Z"), at("2027-07-07T22:00Z")]], holdMs: HOLD, tomorrow: null };
  assert.equal(planVisit([row("c", summer, "now")], [1], { after: "18:00" }, at("2027-07-07T09:00Z")).stops[0].from, at("2027-07-07T17:00Z"));
  assert.throws(() => planVisit([], [1], { after: "6pm" }, NOW), TypeError);
});

test("opening times from a pharmacy are read strictly", () => {
  assert.deepEqual(readTimes(early), early);
  assert.deepEqual(readTimes({ ...early, tomorrow: null }).tomorrow, null);
  for (const bad of [undefined, {}, { ...early, open: "x" }, { ...early, open: [[2, 1]] }, { ...early, open: [[5, 9], [7, 12]] }, { ...early, open: Array(13).fill([1, 2]) }, { ...early, holdMs: "2h" }, { ...early, tomorrow: { from: 1 } }, { ...early, open: [["1", "2"]] }]) assert.equal(readTimes(bad), null);
});

test("of two plans with as many stops, the earlier one, whichever pharmacy it starts from", () => {
  // Item 2 is at both: taken at "a" it makes the visit later than taken at "c".
  const slow = { ...early, open: [[at("2026-12-23T10:00Z"), at("2026-12-23T17:30Z")]] };
  const rows = [row("late", late, "now", "now", "not_listed"), row("a", slow, "not_listed", "now", "now"), row("b", early, "now", "not_listed", "not_listed")];
  assert.deepEqual(brief(planVisit(rows, [1, 2, 3], {}, NOW)), [[["a", "2+3", "23T10:00"], ["b", "1", "23T10:00"]], []]);
});
