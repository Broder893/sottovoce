// Invented. Server only: never copy this into sites/, where any visitor could read it.
// `now` counts packs on the shelf. `tomorrow` means the pharmacy can order one for tomorrow.
export const SHOP = "harbour_street";
export const STOCK = [
  { id: "methylphenidate-18", now: 0, tomorrow: true },
  { id: "quetiapine-25", now: 8, tomorrow: true },
  { id: "amoxicillin-500", now: 16, tomorrow: true },
  { id: "metformin-500", now: 18, tomorrow: true },
  { id: "semaglutide-1", now: 3, tomorrow: false },
  { id: "tenofovir-emtricitabine", now: 0, tomorrow: true },
];
