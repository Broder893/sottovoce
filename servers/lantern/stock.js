// Invented. Server only: never copy this into sites/, where any visitor could read it.
// `now` counts packs on the shelf. `tomorrow` means the pharmacy can order one for tomorrow.
// The demo relies on Lantern having no methylphenidate.
//
// The AI sees which pharmacies have "item 1". So that this does not give the medicine away, every
// pattern of the three pharmacies' answers fits at least three medicines (kit/tests/stock.test.mjs).
export { SHOP } from "../../sites/lantern/shop.js";
export const STOCK = [
  { id: "amoxicillin-250-suspension", now: 7, tomorrow: true },
  { id: "amoxicillin-500", now: 13, tomorrow: true },
  { id: "furosemide-40", now: 15, tomorrow: true },
  { id: "insulin-glargine-100", now: 0, tomorrow: true },
  { id: "lamotrigine-100", now: 5, tomorrow: true },
  { id: "levothyroxine-50", now: 0, tomorrow: true },
  { id: "metformin-500", now: 10, tomorrow: true },
  { id: "methotrexate-2-5", now: 3, tomorrow: true },
  { id: "salbutamol-100", now: 0, tomorrow: true },
  { id: "sertraline-50", now: 0, tomorrow: true },
];
