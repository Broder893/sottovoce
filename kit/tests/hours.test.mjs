// Opening hours, the open or closed state and the end of a hold, in the shop's own time zone.
// The clock changes used here: 28 March 2027 at 01:00 GMT, 31 October 2027 at 02:00 BST.
import assert from "node:assert/strict";
import test from "node:test";
import { collection, dateAndTime, hourNow, openState, shortTime, visitTimes, week } from "../pharmacy-site/hours.js";

const day = [["09:00", "13:00"], ["14:00", "17:30"]];
const DAYTIME = { timeZone: "Europe/London", hours: { mon: day, tue: day, wed: day, thu: day, fri: day, sat: [["09:00", "13:00"]], sun: [] } };
const evening = [["16:00", "24:00"]];
const LATE = { timeZone: "Europe/London", hours: { mon: evening, tue: evening, wed: evening, thu: evening, fri: [["14:00", "02:30"]], sat: [["14:00", "02:30"]], sun: evening } };
const at = (utc, shop) => openState(Date.parse(utc), shop).text;
const heldUntil = (when, utc, shop) => new Date(collection(when, Date.parse(utc), shop).until).toISOString().replace(":00.000Z", "Z");
const readyFrom = (when, utc, shop) => new Date(collection(when, Date.parse(utc), shop).from).toISOString().replace(":00.000Z", "Z");

test("open and closed through a day, to the minute", () => {
  // Monday 11 January 2027
  assert.equal(at("2027-01-11T08:59:59Z", DAYTIME), "Closed, opens today at 09:00 GMT");
  assert.equal(at("2027-01-11T09:00:00Z", DAYTIME), "Open until 13:00 GMT");
  assert.equal(at("2027-01-11T12:59:59Z", DAYTIME), "Open until 13:00 GMT");
  assert.equal(at("2027-01-11T13:00:00Z", DAYTIME), "Closed, opens today at 14:00 GMT");
  assert.equal(at("2027-01-11T17:30:00Z", DAYTIME), "Closed, opens tomorrow at 09:00 GMT");
});

test("the next opening skips closed days", () => {
  assert.equal(at("2027-01-16T13:00:00Z", DAYTIME), "Closed, opens on Monday at 09:00 GMT");
  assert.equal(at("2027-01-17T12:00:00Z", DAYTIME), "Closed, opens tomorrow at 09:00 GMT");
  assert.equal(at("2027-01-11T12:00:00Z", { ...DAYTIME, hours: {} }), "Closed until further notice");
  // Open one day a week, and it has just closed.
  assert.equal(at("2027-01-11T18:00:00Z", { ...DAYTIME, hours: { mon: day } }), "Closed, opens on Monday at 09:00 GMT");
});

test("a shop that closes at or after midnight", () => {
  assert.equal(at("2027-01-14T23:59:00Z", LATE), "Open until midnight GMT");
  assert.equal(at("2027-01-15T00:00:00Z", LATE), "Closed, opens today at 14:00 GMT");
  assert.equal(at("2027-01-15T23:30:00Z", LATE), "Open until 02:30 GMT");
  assert.equal(at("2027-01-16T02:29:00Z", LATE), "Open until 02:30 GMT"); // on Friday's hours
  assert.equal(at("2027-01-16T02:30:00Z", LATE), "Closed, opens today at 14:00 GMT");
});

test("the clocks go forward in March", () => {
  assert.equal(at("2027-03-26T09:00:00Z", DAYTIME), "Open until 13:00 GMT");
  assert.equal(at("2027-03-27T14:00:00Z", DAYTIME), "Closed, opens on Monday at 09:00 BST");
  assert.equal(at("2027-03-29T07:59:00Z", DAYTIME), "Closed, opens today at 09:00 BST");
  assert.equal(at("2027-03-29T08:00:00Z", DAYTIME), "Open until 13:00 BST");
  // That night 01:00 GMT is already 02:00 BST, so the shop closes half an hour later.
  assert.equal(at("2027-03-28T00:30:00Z", LATE), "Open until 02:30 BST");
  assert.equal(at("2027-03-28T01:29:00Z", LATE), "Open until 02:30 BST");
  assert.equal(at("2027-03-28T01:30:00Z", LATE), "Closed, opens today at 16:00 BST");
});

test("the clocks go back in October", () => {
  assert.equal(at("2027-10-29T08:00:00Z", DAYTIME), "Open until 13:00 BST");
  assert.equal(at("2027-10-30T13:00:00Z", DAYTIME), "Closed, opens on Monday at 09:00 GMT");
  assert.equal(at("2027-11-01T08:59:00Z", DAYTIME), "Closed, opens today at 09:00 GMT");
  assert.equal(at("2027-11-01T09:00:00Z", DAYTIME), "Open until 13:00 GMT");
  assert.equal(at("2027-10-31T02:29:00Z", LATE), "Open until 02:30 GMT");
  assert.equal(at("2027-10-31T02:30:00Z", LATE), "Closed, opens today at 16:00 GMT");
});

test("a time that the clock shows twice, or skips", () => {
  const until = (time) => ({ timeZone: "Europe/London", hours: { sat: [["14:00", time]], sun: [["16:00", "20:00"]] } });
  // 01:30 comes at 00:30Z and again at 01:30Z. The shop closes at the first and does not open again.
  assert.equal(at("2027-10-31T00:29:00Z", until("01:30")), "Open until 01:30 BST");
  for (const time of ["00:30", "01:00", "01:29", "01:30"]) assert.equal(at(`2027-10-31T${time}:00Z`, until("01:30")), "Closed, opens today at 16:00 GMT");
  // 01:00 does not come: at that moment the clock already shows 02:00.
  assert.equal(at("2027-03-28T00:59:00Z", until("01:00")), "Open until 02:00 BST");
  assert.equal(at("2027-03-28T01:00:00Z", until("01:00")), "Closed, opens today at 16:00 BST");
  // Hours that fall inside the skipped hour, or in the middle of it.
  const night = (...hours) => ({ timeZone: "Europe/London", hours: { sun: [hours, ["09:00", "12:00"]] } });
  assert.equal(at("2027-03-28T00:30:00Z", night("01:00", "02:00")), "Closed, opens today at 09:00 BST");
  assert.equal(at("2027-03-28T00:30:00Z", night("01:30", "02:15")), "Closed, opens today at 09:00 BST");
});

test("a hold on a shelf item in the middle of opening hours lasts two hours", () => {
  assert.equal(heldUntil("now", "2027-01-11T09:00Z", DAYTIME), "2027-01-11T11:00Z");
  assert.equal(heldUntil("now", "2027-01-11T11:00Z", DAYTIME), "2027-01-11T13:00Z", "it may end at closing time");
  assert.equal(readyFrom("now", "2027-01-11T10:07Z", DAYTIME), "2027-01-11T10:07Z");
  assert.equal(heldUntil("now", "2027-01-11T10:07:00.001Z", DAYTIME), "2027-01-11T12:08Z", "to the full minute, never less than two hours");
});

test("closed hours do not count", () => {
  assert.equal(heldUntil("now", "2027-01-11T12:30Z", DAYTIME), "2027-01-11T15:30Z", "over lunch");
  assert.equal(heldUntil("now", "2027-01-11T13:00Z", DAYTIME), "2027-01-11T16:00Z", "at the start of lunch");
  assert.equal(heldUntil("now", "2027-01-11T17:00Z", DAYTIME), "2027-01-12T10:30Z", "30 minutes before closing");
  assert.equal(heldUntil("now", "2027-01-11T17:29:59Z", DAYTIME), "2027-01-12T11:00Z", "one second before closing");
  assert.equal(heldUntil("now", "2027-01-11T17:30Z", DAYTIME), "2027-01-12T11:00Z", "at closing time");
  assert.equal(heldUntil("now", "2027-01-12T03:00Z", DAYTIME), "2027-01-12T11:00Z", "at night");
  assert.equal(heldUntil("now", "2027-01-16T12:00Z", DAYTIME), "2027-01-18T10:00Z", "from Saturday to Monday");
  assert.equal(readyFrom("now", "2027-01-16T13:00Z", DAYTIME), "2027-01-18T09:00Z");
  const brief = { ...DAYTIME, hours: { wed: [["10:00", "10:45"]] } };
  assert.equal(heldUntil("now", "2027-01-11T09:00Z", brief), "2027-01-27T10:30Z", "over three short weekly openings");
});

test("an item ordered for tomorrow is held from the next day's first opening", () => {
  assert.equal(readyFrom("tomorrow", "2027-01-11T10:00Z", DAYTIME), "2027-01-12T09:00Z");
  assert.equal(heldUntil("tomorrow", "2027-01-11T10:00Z", DAYTIME), "2027-01-12T11:00Z");
  assert.equal(heldUntil("tomorrow", "2027-01-11T23:59:59Z", DAYTIME), "2027-01-12T11:00Z");
  assert.equal(heldUntil("tomorrow", "2027-01-12T00:00Z", DAYTIME), "2027-01-13T11:00Z", "after midnight, tomorrow is a day later");
  assert.equal(heldUntil("tomorrow", "2027-01-15T10:00Z", DAYTIME), "2027-01-16T11:00Z", "on Friday");
  assert.equal(heldUntil("tomorrow", "2027-01-16T10:00Z", DAYTIME), "2027-01-18T11:00Z", "on Saturday, with Sunday closed");
  // In summer the shop's midnight is at 23:00Z.
  assert.equal(heldUntil("tomorrow", "2027-07-05T22:59Z", DAYTIME), "2027-07-06T10:00Z");
  assert.equal(heldUntil("tomorrow", "2027-07-05T23:00Z", DAYTIME), "2027-07-07T10:00Z");
});

test("holds at a shop that closes at or after midnight", () => {
  assert.equal(heldUntil("now", "2027-01-14T22:00Z", LATE), "2027-01-15T00:00Z");
  assert.equal(heldUntil("now", "2027-01-14T23:00Z", LATE), "2027-01-15T15:00Z");
  assert.equal(heldUntil("now", "2027-01-15T23:00Z", LATE), "2027-01-16T01:00Z", "past midnight on Friday's hours");
  assert.equal(heldUntil("now", "2027-01-16T01:30Z", LATE), "2027-01-16T15:00Z");
  // Friday's hours still run on Saturday, but that is not when tomorrow's order comes.
  assert.equal(readyFrom("tomorrow", "2027-01-15T20:00Z", LATE), "2027-01-16T14:00Z");
  assert.equal(readyFrom("tomorrow", "2027-01-16T01:00Z", LATE), "2027-01-17T16:00Z");
});

test("holds across the clock changes", () => {
  // Saturday to Monday, over the change in between.
  assert.equal(heldUntil("now", "2027-03-27T12:30Z", DAYTIME), "2027-03-29T09:30Z");
  assert.equal(heldUntil("now", "2027-10-30T11:30Z", DAYTIME), "2027-11-01T10:30Z");
  assert.equal(heldUntil("tomorrow", "2027-03-27T12:30Z", DAYTIME), "2027-03-29T10:00Z");
  assert.equal(heldUntil("tomorrow", "2027-10-30T11:30Z", DAYTIME), "2027-11-01T11:00Z");
  // While the shop is open: Saturday 14:00 to 02:30.
  assert.equal(heldUntil("now", "2027-03-27T23:30Z", LATE), "2027-03-28T01:30Z", "until 02:30 BST, two real hours later");
  assert.equal(heldUntil("now", "2027-03-28T00:30Z", LATE), "2027-03-28T16:00Z", "one hour, then one from 16:00 BST");
  assert.equal(heldUntil("now", "2027-10-31T00:15Z", LATE), "2027-10-31T02:15Z", "the hour that comes twice counts twice");
});

/** The shop's hours read minute by minute from a wall clock, with none of the code under test. */
function openMinutes(shop, start, count) {
  const format = new Intl.DateTimeFormat("en-GB", { timeZone: shop.timeZone, weekday: "short", hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
  const names = ["mon", "tue", "wed", "thu", "fri", "sat", "sun"];
  return Array.from({ length: count }, (_, i) => {
    const { weekday, hour, minute } = Object.fromEntries(format.formatToParts(start + i * 60_000).map((p) => [p.type, p.value]));
    const today = names.indexOf(weekday.toLowerCase());
    const time = `${hour}:${minute}`;
    return shop.hours[names[today]].some(([from, to]) => from <= time && (to <= from || time < to))
      || shop.hours[names[(today + 6) % 7]].some(([from, to]) => to <= from && time < to);
  });
}

test("every seventh minute of three weeks, at every pharmacy, against a count of open minutes", async () => {
  for (const name of ["harbour_street", "old_mill", "lantern"]) {
    const { SHOP } = await import(`../../sites/${name}/shop.js`);
    for (const date of ["2027-01-11", "2027-03-22", "2027-10-25"]) { // the last two hold a clock change
      const start = Date.parse(`${date}T00:00Z`);
      const open = openMinutes(SHOP, start, 12 * 1440);
      const ends = []; // ends[n]: the moment when n open minutes have passed since the start
      open.forEach((isOpen, i) => isOpen && ends.push(start + (i + 1) * 60_000));
      let passed = 0;
      for (let i = 0; i < 7 * 1440; i += 1) {
        if (i % 7 === 0) {
          const now = start + i * 60_000;
          assert.equal(openState(now, SHOP).open, open[i], `${name}: open at ${new Date(now).toISOString()}`);
          assert.equal(collection("now", now, SHOP).until, ends[passed + 119], `${name}: held at ${new Date(now).toISOString()}`);
        }
        if (open[i]) passed += 1;
      }
    }
  }
});

/** The opening periods for planning a visit, such as "2027-01-15T09:00Z 13:00Z". */
const periods = (utc, shop) =>
  visitTimes(Date.parse(utc), shop).open.map((period) => period.map((at) => new Date(at).toISOString().replace(":00.000Z", "Z")).join(" "));

test("times for planning a visit: from the period that is on, for 3 days, with Sunday closed", () => {
  const now = Date.parse("2027-01-15T10:07:30.250Z"); // a Friday
  assert.deepEqual(periods("2027-01-15T10:07:30.250Z", DAYTIME), [
    "2027-01-15T09:00Z 2027-01-15T13:00Z", "2027-01-15T14:00Z 2027-01-15T17:30Z",
    "2027-01-16T09:00Z 2027-01-16T13:00Z", "2027-01-18T09:00Z 2027-01-18T13:00Z",
  ]);
  assert.equal(periods("2027-01-15T13:00Z", DAYTIME)[0], "2027-01-15T14:00Z 2027-01-15T17:30Z", "not one that has just ended");
  const times = visitTimes(now, DAYTIME);
  assert.deepEqual(Object.keys(times), ["open", "holdMs", "tomorrow"]);
  assert.equal(times.holdMs, 7_200_000);
  assert.deepEqual(times.tomorrow, { from: Date.parse("2027-01-16T09:00Z"), until: Date.parse("2027-01-16T11:00Z") });
  for (const at of [...times.open.flat(), ...Object.values(times.tomorrow)]) assert.ok(Number.isInteger(at));
});

test("times for planning a visit: a period that runs past midnight is one period", () => {
  assert.deepEqual(periods("2027-01-16T01:00Z", LATE), [ // still on Friday's hours
    "2027-01-15T14:00Z 2027-01-16T02:30Z", "2027-01-16T14:00Z 2027-01-17T02:30Z",
    "2027-01-17T16:00Z 2027-01-18T00:00Z", "2027-01-18T16:00Z 2027-01-19T00:00Z",
  ]);
});

test("times for planning a visit across the clock changes", () => {
  assert.deepEqual(periods("2027-03-27T12:00Z", DAYTIME), [
    "2027-03-27T09:00Z 2027-03-27T13:00Z", "2027-03-29T08:00Z 2027-03-29T12:00Z",
    "2027-03-29T13:00Z 2027-03-29T16:30Z", "2027-03-30T08:00Z 2027-03-30T12:00Z",
  ]);
  assert.deepEqual(periods("2027-03-27T20:00Z", LATE).slice(0, 2), ["2027-03-27T14:00Z 2027-03-28T01:30Z", "2027-03-28T15:00Z 2027-03-28T23:00Z"]);
  assert.deepEqual(periods("2027-10-30T20:00Z", LATE).slice(0, 2), ["2027-10-30T13:00Z 2027-10-31T02:30Z", "2027-10-31T16:00Z 2027-11-01T00:00Z"]);
});

test("times for planning a visit: at most 12 periods", () => {
  const often = Array.from({ length: 6 }, (_, i) => [`${10 + i}:00`, `${10 + i}:30`]);
  const { open } = visitTimes(Date.parse("2027-01-11T00:00Z"), { ...DAYTIME, hours: { mon: often, tue: often, wed: often } });
  assert.equal(open.length, 12);
  assert.equal(open.at(-1)[1], Date.parse("2027-01-12T15:30Z"));
});

test("a shop that never opens holds nothing", () => {
  for (const hours of [{}, { mon: [], sun: [] }]) assert.equal(collection("now", Date.now(), { ...DAYTIME, hours }), null);
});

test("another time zone, with its own dates for the changes", () => {
  const boston = { timeZone: "America/New_York", hours: { sat: [["09:00", "13:00"]], mon: [["09:00", "17:00"]] } };
  assert.equal(heldUntil("now", "2027-03-13T17:00Z", boston), "2027-03-15T14:00Z"); // 13 to 15 March, over the 14th
  assert.equal(heldUntil("tomorrow", "2027-03-14T03:00Z", boston), "2027-03-15T15:00Z"); // still Saturday there
});

test("times as people read them", () => {
  const short = (utc) => shortTime(Date.parse(utc), DAYTIME);
  assert.equal(short("2026-12-23T11:00Z"), "Wed 23 Dec, 11:00 GMT");
  assert.equal(short("2027-07-01T12:00Z"), "Thu 1 Jul, 13:00 BST");
  assert.equal(short("2027-09-05T08:05Z"), "Sun 5 Sep, 09:05 BST");
  assert.equal(short("2027-01-12T00:00Z"), "Mon 11 Jan, 23:59 GMT", "midnight belongs to the day that ends");
  assert.equal(dateAndTime(Date.parse("2027-01-11T09:00Z"), DAYTIME), "Monday 11 January 2027, 09:00 GMT");
  assert.equal(hourNow(Date.parse("2027-07-01T12:30Z"), DAYTIME), 13.5);
});

test("the week starts on Monday and marks today in the shop's time zone", () => {
  const days = week(Date.parse("2027-07-05T23:30:00Z"), DAYTIME); // already Tuesday in London
  assert.equal(days[0].name, "Monday");
  assert.deepEqual(days.filter((d) => d.today).map((d) => d.name), ["Tuesday"]);
  assert.deepEqual(days.map((d) => d.hours).slice(4), ["09:00 to 13:00, 14:00 to 17:30", "09:00 to 13:00", "closed"]);
  assert.deepEqual(week(Date.now(), LATE)[4].ranges, [[840, 1590]]);
});
