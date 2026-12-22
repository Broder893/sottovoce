// The facts about this pharmacy, worked out from shop.js and a clock. No page and no network, so
// the page, the assistant, other sites' assistants and the tests all get the same answers.
//
// Hours are the clock on the shop's wall: "24:00" is midnight, and a closing time at or before
// the opening time, such as ["14:00", "01:00"], falls on the next day.
import { SHOP } from "./shop.js";

const DAYS = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];
const DAY = 1440; // minutes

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

/** What the clock on the shop's wall shows. */
function wall(date, shop) {
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: shop.timeZone, weekday: "long", day: "numeric", month: "long", year: "numeric",
    hour: "2-digit", minute: "2-digit", hourCycle: "h23", timeZoneName: "short",
  }).formatToParts(date);
  const { weekday, day, month, year, hour, minute, timeZoneName } = Object.fromEntries(parts.map((p) => [p.type, p.value]));
  const zone = timeZoneName === "GMT+0" ? "GMT" : timeZoneName; // Chromium says "GMT+0", Node says "GMT"
  return { day: DAYS.indexOf(weekday), minute: Number(hour) * 60 + Number(minute), date: `${weekday} ${day} ${month} ${year}`, zone };
}

/** Whether the shop is open, and when that changes next. */
export function openState(date = new Date(), shop = SHOP) {
  const { day, minute, zone } = wall(date, shop);
  for (const before of [0, 1]) { // yesterday's hours may run past midnight
    const now = minute + before * DAY;
    const range = rangesOn(day - before, shop).find(([from, to]) => from <= now && now < to);
    if (range) return { open: true, text: `Open now until ${clock(range[1])} ${zone}` };
  }
  for (let ahead = 0; ahead <= 7; ahead += 1) {
    const range = rangesOn(day + ahead, shop).find(([from]) => ahead > 0 || from > minute);
    if (!range) continue;
    // The clocks may change before then, so take the zone of that moment.
    const opens = wall(new Date(date.getTime() + (ahead * DAY + range[0] - minute) * 60_000), shop);
    const when = ["today", "tomorrow"][ahead] ?? `on ${DAYS[(day + ahead) % 7]}`;
    return { open: false, text: `Closed now. Opens ${when} at ${clock(range[0])} ${opens.zone}` };
  }
  return { open: false, text: "Closed until further notice" };
}

/** The week from Monday, with today marked. */
export function week(date = new Date(), shop = SHOP) {
  const today = wall(date, shop).day;
  return DAYS.map((name, day) => {
    const ranges = rangesOn(day, shop);
    return { name, ranges, hours: hoursText(ranges), today: day === today };
  });
}

/** The time on the shop's wall in hours, such as 16.5. */
export const hourNow = (date = new Date(), shop = SHOP) => wall(date, shop).minute / 60;

/** A moment as people here read it: "16:40 GMT", with the weekday when it is not today. */
export function showTime(moment, now = new Date(), shop = SHOP) {
  const then = wall(new Date(moment), shop);
  const time = `${clock(then.minute)} ${then.zone}`;
  return then.date === wall(now, shop).date ? time : `${DAYS[then.day]} ${time}`;
}

/** Everything the assistant may say about this pharmacy. */
export function pharmacyInfo(date = new Date(), shop = SHOP) {
  const now = wall(date, shop);
  const days = week(date, shop);
  const { open, text } = openState(date, shop);
  return {
    name: shop.name,
    about: shop.tagline,
    address: shop.address,
    phone: shop.phone,
    now: `${now.date}, ${clock(now.minute)} ${now.zone}`,
    timeZone: shop.timeZone,
    open,
    status: text,
    hoursToday: days[now.day].hours,
    hoursThisWeek: Object.fromEntries(days.map((d) => [d.name, d.hours])),
    services: shop.services,
    askingAboutStock: `Phone ${shop.phone}, or use Sottovoce at ${shop.callers[0]}/, which asks us without revealing the medicine's name.`,
    link: new URL("./", import.meta.url).href,
    note: "This pharmacy, its stock and its reservations are invented for a demo.",
  };
}

/** The action that reads those facts. The page and the bridge register it with their own policy. */
export const infoAction = (policy) => ({
  name: "get_pharmacy_info",
  description: "Read this pharmacy's opening hours today and this week, whether it is open now, its address, phone, services and link, and how to ask about stock without naming a medicine. Changes nothing. Call it before every answer about them.",
  effect: "read",
  inputSchema: { type: "object", properties: {}, additionalProperties: false },
  execute: () => pharmacyInfo(),
  ...policy,
});
