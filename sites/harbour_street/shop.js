// Everything about this pharmacy that its page and its assistant say. All of it is invented.
const WEEKDAY = [["07:30", "19:00"]];

export const SHOP = {
  shop: "harbour_street",
  name: "Harbour Street Pharmacy",
  primary: "#0a3d9c",
  callers: ["http://127.0.0.1:8080"], // the exact Sottovoce origins that may reserve here
  tagline: "A quick, modern pharmacy by the ferry steps.",
  brandNote: "Two counters, one to hand in and one to collect. Most people are back outside before the next ferry has tied up.",
  address: "4 Harbour Street, Marlhaven",
  phone: "555-0118",
  timeZone: "Europe/London",
  hours: { mon: WEEKDAY, tue: WEEKDAY, wed: WEEKDAY, thu: WEEKDAY, fri: WEEKDAY, sat: [["08:00", "18:00"]], sun: [["10:00", "16:00"]] },
  services: [
    { name: "Prescriptions while you wait", detail: "Hand in at the first counter, collect at the second." },
    { name: "Travel clinic", detail: "Vaccinations and travel forms, Tuesday and Thursday, by appointment." },
    { name: "Blood pressure check", detail: "Walk in at any time. It takes about ten minutes." },
    { name: "First-aid kits for boats", detail: "Bring yours in. We check the dates and replace what has expired." },
  ],
};
