// The shop's clock: when it is open, and until when it holds an item. The page, the reservation
// window and the pharmacy's server all use it, so they cannot disagree. It reads no clock and no
// page: `now` is in milliseconds, and `shop` needs hours and timeZone, as in shop.js.
//
// Hours are the clock on the shop's wall: "24:00" is midnight, and a closing time at or before
// the opening time, such as ["14:00", "01:00"], falls on the next day.
const DAYS = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];
const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const MINUTE = 60_000;
const DAY = 1440; // minutes
const LOOK_AHEAD = 60; // days
const HOLD_MS = 120 * MINUTE; // of opening time
const VISIT_MS = 3 * DAY * MINUTE; // how far ahead a visit is planned
const VISIT_PERIODS = 12; // and in how many opening periods at most

const minutesOf = (text) => Number(text.slice(0, 2)) * 60 + Number(text.slice(3));
const clock = (minutes) =>
  minutes === DAY ? "midnight" : [Math.floor(minutes / 60) % 24, minutes % 60].map((n) => String(n).padStart(2, "0")).join(":");

/** One weekday's opening times as [from, to], in minutes after its midnight. 0 is Monday. */
function rangesOn(day, shop) {
  const times = shop.hours[DAYS[(day + 7) % 7].slice(0, 3).toLowerCase()] ?? [];
  return times.map(([from, to]) => {
    const [opens, closes] = [minutesOf(from), minutesOf(to)];
    return [opens, closes > opens ? closes : closes + DAY];
  });
}

const hoursText = (ranges) => ranges.map(([from, to]) => `${clock(from)} to ${clock(to)}`).join(", ") || "closed";

const formats = new Map(); // one for each time zone, because making one is slow
function formatFor(timeZone) {
  if (!formats.has(timeZone)) {
    formats.set(timeZone, new Intl.DateTimeFormat("en-GB", {
      timeZone, year: "numeric", month: "numeric", day: "numeric",
      hour: "numeric", minute: "numeric", hourCycle: "h23", timeZoneName: "short",
    }));
  }
  return formats.get(timeZone);
}

/** What the clock on the shop's wall shows. `reading` is that date and time in ms, as if in UTC. */
function wall(moment, shop) {
  const parts = formatFor(shop.timeZone).formatToParts(moment);
  const { year, month, day, hour, minute, timeZoneName } = Object.fromEntries(parts.map((p) => [p.type, p.value]));
  const reading = Date.UTC(year, month - 1, day, hour, minute);
  return {
    reading, year,
    day: Number(day),
    month: MONTHS[month - 1],
    weekday: (new Date(reading).getUTCDay() + 6) % 7,
    minute: Number(hour) * 60 + Number(minute),
    zone: timeZoneName === "GMT+0" ? "GMT" : timeZoneName, // Chromium says "GMT+0", Node says "GMT"
  };
}

/**
 * The moment when the shop's wall clock shows `reading`. When the clocks go back it shows some
 * times twice, and this is the first. When they go forward it skips an hour, and a time in that
 * hour counts as one hour later: 01:30 is the moment when the clock shows 02:30.
 */
function momentOf(reading, shop) {
  const offset = (moment) => wall(moment, shop).reading - moment;
  const early = reading - offset(reading - DAY * MINUTE); // by the offset before any change today
  const moment = reading - offset(early);
  return offset(moment) === offset(early) ? moment : early;
}

/**
 * The shop's opening times as moments, in order. They start with yesterday's, which may run past
 * midnight. `ahead` counts the days from today to the day they belong to.
 */
function* openings(now, shop) {
  const today = wall(now, shop);
  const midnight = today.reading - today.minute * MINUTE;
  for (let ahead = -1; ahead <= LOOK_AHEAD; ahead += 1) {
    for (const range of rangesOn(today.weekday + ahead, shop)) {
      const [from, to] = range.map((minutes) => momentOf(midnight + (ahead * DAY + minutes) * MINUTE, shop));
      if (to > Math.max(from, now)) yield { ahead, from, to };
    }
  }
}

/** Whether the shop is open, and when that changes next. */
export function openState(now, shop) {
  for (const { ahead, from, to } of openings(now, shop)) {
    if (from <= now) {
      const closes = wall(to, shop);
      return { open: true, text: `Open until ${clock(closes.minute || DAY)} ${closes.zone}` };
    }
    const opens = wall(from, shop);
    const day = ["today", "tomorrow"][ahead] ?? `on ${DAYS[opens.weekday]}`;
    return { open: false, text: `Closed, opens ${day} at ${clock(opens.minute)} ${opens.zone}` };
  }
  return { open: false, text: "Closed until further notice" };
}

/**
 * When an item reserved now can be collected: {from, until}, or null when the shop never opens.
 * It is held for 2 hours of opening time, so closed hours do not count. They start now when it is
 * on the shelf, and at the first opening of the next day or later when it is ordered for tomorrow.
 */
export function collection(when, now, shop) {
  let left = HOLD_MS;
  let first;
  for (const { ahead, from, to } of openings(now, shop)) {
    if (when === "tomorrow" && ahead < 1) continue;
    const start = Math.max(from, now);
    first ??= start;
    // To the full minute, because that is what people are shown.
    if (start + left <= to) return { from: first, until: Math.ceil((start + left) / MINUTE) * MINUTE };
    left -= to - start;
  }
  return null;
}

/**
 * What a page needs to plan a visit, in ms: the opening periods from now on, in order, of which
 * the first may have begun already, how long a hold lasts, and collection() for tomorrow's items.
 */
export function visitTimes(now, shop) {
  const open = [];
  for (const { from, to } of openings(now, shop)) {
    if (from > now + VISIT_MS || open.length === VISIT_PERIODS) break;
    open.push([from, to]);
  }
  return { open, holdMs: HOLD_MS, tomorrow: collection("tomorrow", now, shop) };
}

/** The week from Monday, with today marked. */
export function week(now, shop) {
  const today = wall(now, shop).weekday;
  return DAYS.map((name, day) => {
    const ranges = rangesOn(day, shop);
    return { name, ranges, hours: hoursText(ranges), today: day === today };
  });
}

/** The time on the shop's wall in hours, such as 16.5. */
export const hourNow = (now, shop) => wall(now, shop).minute / 60;

/** Such as "Monday 11 January 2027, 09:00 GMT". */
export function dateAndTime(moment, shop) {
  const { weekday, day, month, year, minute, zone } = wall(moment, shop);
  return `${DAYS[weekday]} ${day} ${month} ${year}, ${clock(minute)} ${zone}`;
}

/** Such as "Wed 23 Dec, 11:00 GMT". Midnight becomes 23:59, because it could mean either day. */
export function shortTime(moment, shop) {
  let at = wall(moment, shop);
  if (at.minute === 0) at = wall(moment - MINUTE, shop);
  return `${DAYS[at.weekday].slice(0, 3)} ${at.day} ${at.month.slice(0, 3)}, ${clock(at.minute)} ${at.zone}`;
}
