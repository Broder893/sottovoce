// Invented, so it can be in a public repository. A real stock list is for the server only.
// Never copy this into sites/, which browsers read.
// `now` counts packs on the shelf. `tomorrow` means the pharmacy can order one for tomorrow.
//
// The AI sees which pharmacies have "item 1". So that this does not give the medicine away, every
// pattern of the three pharmacies' answers fits at least three medicines, and a shelf holds more
// packs than a pharmacy can put on hold, so reservations never change one (kit/tests/stock.test.mjs).
export { SHOP } from "../../sites/harbour_street/shop.js";
export const STOCK = [
  { id: "amoxicillin-500", now: 216, tomorrow: true },
  { id: "atomoxetine-40", now: 204, tomorrow: true },
  { id: "estradiol-patch-50", now: 0, tomorrow: true },
  { id: "furosemide-40", now: 212, tomorrow: true },
  { id: "metformin-500", now: 218, tomorrow: true },
  { id: "methylphenidate-18", now: 0, tomorrow: true },
  { id: "quetiapine-25", now: 208, tomorrow: true },
  { id: "semaglutide-1", now: 203, tomorrow: false },
  { id: "tenofovir-emtricitabine", now: 0, tomorrow: true },
];
