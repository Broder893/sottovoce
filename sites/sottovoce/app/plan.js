// When and where to collect the items: in as few stops as possible, at a time that suits the
// visitor. The page works it out from the pharmacies' answers, so the model only reads the result.
import { TIME_ZONE } from "./pharmacies.js";

const MINUTE = 60_000;
const DAY = 86_400_000;
const LEAST = 10 * MINUTE; // a visit shorter than this before closing is no plan
const LATE = 30 * MINUTE; // a hold must outlast the planned arrival by this
/** A time on a 24-hour clock, such as "18:00". */
export const isClock = (text) => /^([01]\d|2[0-3]):[0-5]\d$/.test(text);

const parts = new Intl.DateTimeFormat("en-GB", { timeZone: TIME_ZONE, year: "numeric", month: "numeric", day: "numeric", hour: "numeric", minute: "numeric", hourCycle: "h23" });
/** What the pharmacies' wall clock shows, in ms, as if it were UTC. */
function wall(moment) {
  const p = Object.fromEntries(parts.formatToParts(moment).map(({ type, value }) => [type, Number(value)]));
  return Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute);
}
/** The moment when that clock shows `reading`. */
function momentOf(reading) {
  const guess = reading - (wall(reading) - reading);
  return guess - (wall(guess) - reading);
}

/** Whether two moments are on the same day there. */
export const sameDay = (a, b) => Math.floor(wall(a) / DAY) === Math.floor(wall(b) / DAY);

const isTime = (n) => Number.isSafeInteger(n) && n > 0;
/** A pharmacy's opening times, or null when they are not what its kit sends. A pharmacy can send anything. */
export function readTimes(times) {
  const { open, holdMs, tomorrow } = times ?? {};
  if (!Array.isArray(open) || open.length > 12 || !isTime(holdMs)) return null;
  if (!open.every((o, i) => Array.isArray(o) && o.length === 2 && o.every(isTime) && o[0] < o[1] && (i === 0 || open[i - 1][1] <= o[0]))) return null;
  if (tomorrow && !(isTime(tomorrow.from) && isTime(tomorrow.until))) return null;
  return { open: open.map(([from, to]) => [from, to]), holdMs, tomorrow: tomorrow ? { from: tomorrow.from, until: tomorrow.until } : null };
}

/** The first moment to reserve at, so that a hold counted in opening time still lasts at `visit`. */
function reserveFrom(visit, { open, holdMs }) {
  let left = holdMs - LATE;
  for (const [from, to] of open.filter(([start]) => start < visit).toReversed()) {
    const end = Math.min(to, visit);
    if (end - from >= left) return end - left;
    left -= end - from;
  }
  return 0;
}

/**
 * The earliest visit to one pharmacy that collects as many of `items` as it can, or null. `order`
 * are the items it orders for tomorrow. The others are on the shelf, and `reserveFrom` is when
 * reserving them starts to make sense, or null when that is now.
 */
function stopAt({ pharmacy, name, items, times }, wanted, [start, end], now) {
  let best = null;
  for (const [from, to] of times.open) {
    const [opens, closes] = [Math.max(from, start), Math.min(to, end)];
    const ready = items.filter((x) => wanted.includes(x.item)).flatMap(({ item, availability }) => {
      if (availability === "now") return [{ item, at: opens, until: closes }];
      if (availability !== "tomorrow" || !times.tomorrow) return [];
      return [{ item, at: Math.max(opens, times.tomorrow.from), until: Math.min(closes, times.tomorrow.until) }];
    }).filter((x) => x.until - x.at >= LEAST);
    if (ready.length === 0 || ready.length <= (best?.items.length ?? 0)) continue;
    const [at, until] = [Math.max(...ready.map((x) => x.at)), Math.min(...ready.map((x) => x.until))];
    if (until - at < LEAST) continue;
    const order = ready.map((x) => x.item).filter((n) => items.find((i) => i.item === n).availability === "tomorrow");
    const reserve = order.length < ready.length ? reserveFrom(at, times) : 0;
    best = { pharmacy, name, items: ready.map((x) => x.item), order, from: at, to: until, reserveFrom: reserve > now ? reserve : null, holdMs: times.holdMs };
  }
  return best;
}

/** The fewest stops that collect the most items, and of those the earliest. There are few pharmacies, so every order is tried. */
function fewestStops(rows, wanted, window, now) {
  let best = { stops: [], missing: wanted, end: Infinity };
  const go = (stops, missing, left) => {
    const end = Math.max(0, ...stops.map((s) => s.from));
    const better = [missing.length - best.missing.length, stops.length - best.stops.length, end - best.end].find((n) => n !== 0) ?? 0;
    if (stops.length > 0 && better < 0) best = { stops, missing, end };
    for (const row of missing.length ? left : []) {
      const stop = stopAt(row, missing, window, now);
      if (stop) go([...stops, stop], missing.filter((item) => !stop.items.includes(item)), left.filter((other) => other !== row));
    }
  };
  go([], wanted, rows);
  return { stops: best.stops.toSorted((a, b) => a.from - b.from), missing: best.missing };
}

/**
 * Plan a visit. `rows` are the search's results, `day` is "today" or "tomorrow", and `after` and
 * `before` are times on the pharmacies' clock, such as "18:00". Returns {stops, missing, nearest}:
 * `nearest` is the first plan in the next days, given only when nothing fits the time asked for.
 */
export function planVisit(rows, wanted, { day = "today", after, before } = {}, now = Date.now()) {
  for (const time of [after, before]) if (time !== undefined && !isClock(time)) throw new TypeError("Give times as HH:MM, such as 18:00.");
  const reading = wall(now);
  const midnight = reading - (reading % DAY) + (day === "tomorrow" ? DAY : 0);
  const at = (time, fallback) => momentOf(midnight + (time === undefined ? fallback : (Number(time.slice(0, 2)) * 60 + Number(time.slice(3))) * MINUTE));
  const window = [Math.max(now, at(after, 0)), at(before, DAY)];
  const open = rows.filter((row) => row.answered && row.times);
  const plan = fewestStops(open, wanted, window, now);
  return { ...plan, nearest: plan.stops.length ? null : fewestStops(open, wanted, [now, now + 3 * DAY], now) };
}
