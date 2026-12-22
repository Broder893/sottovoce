// Everything about this pharmacy that its page and its assistant say. All of it is invented.
const WEEKDAY = [["09:00", "13:00"], ["14:00", "17:30"]];

export const SHOP = {
  shop: "old_mill",
  name: "Old Mill Chemist",
  primary: "#14503c",
  callers: ["http://127.0.0.1:8080"], // the exact Sottovoce origins that may reserve here
  tagline: "The independent chemist at the top of Mill Lane.",
  brandNote: "One shop, one family, and a pharmacist who will come out from behind the counter to talk to you.",
  address: "31 Mill Lane, Marlhaven",
  phone: "555-0134",
  timeZone: "Europe/London",
  hours: { mon: WEEKDAY, tue: WEEKDAY, wed: WEEKDAY, thu: WEEKDAY, fri: WEEKDAY, sat: [["09:00", "13:00"]], sun: [] },
  services: [
    { name: "Weekly pill trays", detail: "Packed by day and time, for you or for the person you care for." },
    { name: "Home delivery", detail: "Tuesday and Friday afternoons, anywhere in town." },
    { name: "Sit-down medicines review", detail: "Half an hour with the pharmacist, by appointment." },
    { name: "Hearing aid batteries", detail: "The common sizes, fitted at the counter." },
    { name: "Old medicines taken back", detail: "Bring what you no longer need and we dispose of it safely." },
  ],
};
