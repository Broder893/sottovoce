// Invented, so it can be in a public repository. A real stock list is for the server only.
// Never copy this into sites/, which browsers read.
// `now` counts packs on the shelf. `tomorrow` means the pharmacy can order one for tomorrow.
// The demo relies on Lantern having no methylphenidate.
//
// The AI sees which pharmacies have "item 1". So that this does not give the medicine away, every
// pattern of the three pharmacies' answers fits at least three medicines, and a shelf holds more
// packs than a pharmacy can put on hold, so reservations never change one (kit/tests/stock.test.mjs).
export { SHOP } from "../../sites/lantern/shop.js";
export const STOCK = [
  { id: "amoxicillin-250-suspension", now: 207, tomorrow: true },
  { id: "amoxicillin-500", now: 213, tomorrow: true },
  { id: "furosemide-40", now: 215, tomorrow: true },
  { id: "insulin-glargine-100", now: 0, tomorrow: true },
  { id: "lamotrigine-100", now: 205, tomorrow: true },
  { id: "levothyroxine-50", now: 0, tomorrow: true },
  { id: "metformin-500", now: 210, tomorrow: true },
  { id: "methotrexate-2-5", now: 203, tomorrow: true },
  { id: "salbutamol-100", now: 0, tomorrow: true },
  { id: "sertraline-50", now: 0, tomorrow: true },
];
