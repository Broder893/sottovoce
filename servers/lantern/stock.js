// Invented. Server only: never copy this into sites/, where any visitor could read it.
// `now` counts packs on the shelf. `tomorrow` means the pharmacy can order one for tomorrow.
// The demo relies on Lantern having no methylphenidate.
export const SHOP = "lantern";
export const STOCK = [
  { id: "amoxicillin-250-suspension", now: 7, tomorrow: true },
  { id: "furosemide-40", now: 15, tomorrow: true },
  { id: "lamotrigine-100", now: 5, tomorrow: true },
  { id: "metformin-500", now: 10, tomorrow: true },
  { id: "salbutamol-100", now: 0, tomorrow: true },
];
