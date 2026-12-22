// Invented, so it can be in a public repository. A real stock list is for the server only.
// Never copy this into sites/, which browsers read.
// `now` counts packs on the shelf. `tomorrow` means the pharmacy can order one for tomorrow.
//
// The AI sees which pharmacies have "item 1". So that this does not give the medicine away, every
// pattern of the three pharmacies' answers fits at least three medicines, and a shelf holds more
// packs than a pharmacy can put on hold, so reservations never change one (kit/tests/stock.test.mjs).
export { SHOP } from "../../sites/old_mill/shop.js";
export const STOCK = [
  { id: "estradiol-patch-50", now: 205, tomorrow: true },
  { id: "insulin-glargine-100", now: 209, tomorrow: true },
  { id: "levothyroxine-50", now: 220, tomorrow: true },
  { id: "methylphenidate-18", now: 206, tomorrow: true },
  { id: "salbutamol-100", now: 214, tomorrow: true },
  { id: "sertraline-50", now: 211, tomorrow: true },
  { id: "tenofovir-emtricitabine", now: 202, tomorrow: true },
];
