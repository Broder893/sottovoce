// Invented. Server only: never copy this into sites/, where any visitor could read it.
// `now` counts packs on the shelf. `tomorrow` means the pharmacy can order one for tomorrow.
export const SHOP = "old_mill";
export const STOCK = [
  { id: "methylphenidate-18", now: 6, tomorrow: true },
  { id: "insulin-glargine-100", now: 9, tomorrow: true },
  { id: "levothyroxine-50", now: 20, tomorrow: true },
  { id: "salbutamol-100", now: 14, tomorrow: true },
  { id: "estradiol-patch-50", now: 0, tomorrow: true },
  { id: "sertraline-50", now: 11, tomorrow: true },
];
