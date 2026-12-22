// Opening hours and the open or closed state, in the shop's own time zone.
// The clock changes used here: 28 March 2027 at 01:00 GMT, 31 October 2027 at 02:00 BST.
import assert from "node:assert/strict";
import test from "node:test";
import { openState, pharmacyInfo, showTime, week } from "../pharmacy.js";
import { SHOP } from "../shop.js";

const day = [["09:00", "13:00"], ["14:00", "17:30"]];
const DAYTIME = { timeZone: "Europe/London", hours: { mon: day, tue: day, wed: day, thu: day, fri: day, sat: [["09:00", "13:00"]], sun: [] } };
const evening = [["16:00", "24:00"]];
const LATE = { timeZone: "Europe/London", hours: { mon: evening, tue: evening, wed: evening, thu: evening, fri: [["14:00", "02:30"]], sat: [["14:00", "02:30"]], sun: evening } };
const at = (utc, shop) => openState(new Date(utc), shop).text;

test("open and closed through a day, to the minute", () => {
  // Monday 11 January 2027
  assert.equal(at("2027-01-11T08:59:59Z", DAYTIME), "Closed now. Opens today at 09:00 GMT");
  assert.equal(at("2027-01-11T09:00:00Z", DAYTIME), "Open now until 13:00 GMT");
  assert.equal(at("2027-01-11T12:59:59Z", DAYTIME), "Open now until 13:00 GMT");
  assert.equal(at("2027-01-11T13:00:00Z", DAYTIME), "Closed now. Opens today at 14:00 GMT");
  assert.equal(at("2027-01-11T17:30:00Z", DAYTIME), "Closed now. Opens tomorrow at 09:00 GMT");
});

test("the next opening skips closed days", () => {
  assert.equal(at("2027-01-16T13:00:00Z", DAYTIME), "Closed now. Opens on Monday at 09:00 GMT");
  assert.equal(at("2027-01-17T12:00:00Z", DAYTIME), "Closed now. Opens tomorrow at 09:00 GMT");
  assert.equal(at("2027-01-11T12:00:00Z", { ...DAYTIME, hours: {} }), "Closed until further notice");
  // Open one day a week, and it has just closed.
  assert.equal(at("2027-01-11T18:00:00Z", { ...DAYTIME, hours: { mon: day } }), "Closed now. Opens on Monday at 09:00 GMT");
});

test("a shop that closes at or after midnight", () => {
  assert.equal(at("2027-01-14T23:59:00Z", LATE), "Open now until midnight GMT");
  assert.equal(at("2027-01-15T00:00:00Z", LATE), "Closed now. Opens today at 14:00 GMT");
  assert.equal(at("2027-01-15T23:30:00Z", LATE), "Open now until 02:30 GMT");
  assert.equal(at("2027-01-16T02:29:00Z", LATE), "Open now until 02:30 GMT"); // on Friday's hours
  assert.equal(at("2027-01-16T02:30:00Z", LATE), "Closed now. Opens today at 14:00 GMT");
});

test("the clocks go forward in March", () => {
  assert.equal(at("2027-03-26T09:00:00Z", DAYTIME), "Open now until 13:00 GMT");
  assert.equal(at("2027-03-27T14:00:00Z", DAYTIME), "Closed now. Opens on Monday at 09:00 BST");
  assert.equal(at("2027-03-29T07:59:00Z", DAYTIME), "Closed now. Opens today at 09:00 BST");
  assert.equal(at("2027-03-29T08:00:00Z", DAYTIME), "Open now until 13:00 BST");
  // That night 01:00 GMT is already 02:00 BST, so the shop closes half an hour later.
  assert.equal(at("2027-03-28T01:29:00Z", LATE), "Open now until 02:30 BST");
  assert.equal(at("2027-03-28T01:30:00Z", LATE), "Closed now. Opens today at 16:00 BST");
});

test("the clocks go back in October", () => {
  assert.equal(at("2027-10-29T08:00:00Z", DAYTIME), "Open now until 13:00 BST");
  assert.equal(at("2027-10-30T13:00:00Z", DAYTIME), "Closed now. Opens on Monday at 09:00 GMT");
  assert.equal(at("2027-11-01T08:59:00Z", DAYTIME), "Closed now. Opens today at 09:00 GMT");
  assert.equal(at("2027-11-01T09:00:00Z", DAYTIME), "Open now until 13:00 GMT");
  assert.equal(at("2027-10-31T02:29:00Z", LATE), "Open now until 02:30 GMT");
  assert.equal(at("2027-10-31T02:30:00Z", LATE), "Closed now. Opens today at 16:00 GMT");
});

test("a moment is shown with its zone, and its weekday when it is not today", () => {
  const now = new Date("2027-01-11T22:30:00Z");
  assert.equal(showTime("2027-01-11T23:40:00Z", now, DAYTIME), "23:40 GMT");
  assert.equal(showTime("2027-01-12T00:30:00Z", now, DAYTIME), "Tuesday 00:30 GMT");
  assert.equal(showTime("2027-07-01T12:00:00Z", new Date("2027-07-01T11:00:00Z"), DAYTIME), "13:00 BST");
});

test("the week starts on Monday and marks today in the shop's time zone", () => {
  const days = week(new Date("2027-07-05T23:30:00Z"), DAYTIME); // already Tuesday in London
  assert.equal(days[0].name, "Monday");
  assert.deepEqual(days.filter((d) => d.today).map((d) => d.name), ["Tuesday"]);
  assert.deepEqual(days.map((d) => d.hours).slice(4), ["09:00 to 13:00, 14:00 to 17:30", "09:00 to 13:00", "closed"]);
  assert.deepEqual(week(new Date(), LATE)[4].ranges, [[840, 1590]]);
});

test("this shop's own facts are complete", () => {
  const info = pharmacyInfo();
  for (const key of ["name", "about", "address", "phone"]) assert.ok(info[key], key);
  assert.equal(Object.keys(info.hoursThisWeek).length, 7);
  assert.ok(info.services.length > 0);
  assert.match(info.now, /, \d\d:\d\d (GMT|BST)$/);
  assert.match(info.askingAboutStock, new RegExp(SHOP.phone));
  // A misspelt day or time would silently close the shop.
  for (const [key, ranges] of Object.entries(SHOP.hours)) {
    assert.match(key, /^(mon|tue|wed|thu|fri|sat|sun)$/);
    for (const time of ranges.flat()) assert.match(time, /^([01]\d|2[0-4]):[0-5]\d$/);
  }
});
