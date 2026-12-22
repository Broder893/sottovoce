// Invented. Server only: never copy this into sites/, where any visitor could read it.
// `now` counts packs on the shelf. `tomorrow` means the pharmacy can order one for tomorrow.
//
// The AI sees which pharmacies have "item 1". So that this does not give the medicine away, every
// pattern of the three pharmacies' answers fits at least three medicines (kit/tests/stock.test.mjs).
export { SHOP } from "../../sites/old_mill/shop.js";
export const STOCK = [
  { id: "estradiol-patch-50", now: 5, tomorrow: true },
  { id: "insulin-glargine-100", now: 9, tomorrow: true },
  { id: "levothyroxine-50", now: 20, tomorrow: true },
  { id: "methylphenidate-18", now: 6, tomorrow: true },
  { id: "salbutamol-100", now: 14, tomorrow: true },
  { id: "sertraline-50", now: 11, tomorrow: true },
  { id: "tenofovir-emtricitabine", now: 2, tomorrow: true },
];
