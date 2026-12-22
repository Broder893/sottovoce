// The facts about this pharmacy, worked out from shop.js and a clock. No page and no network, so
// the page, the assistant, other sites' assistants and the tests all get the same answers.
import { dateAndTime, openState, week } from "./hours.js";
import { SHOP } from "./shop.js";

/** Everything the assistant may say about this pharmacy. */
export function pharmacyInfo(now = Date.now(), shop = SHOP) {
  const days = week(now, shop);
  const { open, text } = openState(now, shop);
  return {
    name: shop.name,
    about: shop.tagline,
    address: shop.address,
    phone: shop.phone,
    now: dateAndTime(now, shop),
    timeZone: shop.timeZone,
    open,
    status: text,
    hoursToday: days.find((d) => d.today).hours,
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
