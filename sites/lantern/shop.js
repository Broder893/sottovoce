// Everything about this pharmacy that its page and its assistant say. All of it is invented.
const EVENING = [["14:00", "24:00"]];
const WEEKEND = [["14:00", "01:00"]]; // closes after midnight

export const SHOP = {
  shop: "lantern",
  name: "Lantern Pharmacy",
  primary: "#1b4b5a",
  callers: ["http://127.0.0.1:8080"], // the exact Sottovoce origins that may reserve here
  tagline: "The late pharmacy opposite the station.",
  brandNote: "We open when the others are thinking about closing. Come off the last train, look for the light, and somebody will be here.",
  address: "88 Station Road, Marlhaven",
  phone: "555-0176",
  timeZone: "Europe/London",
  hours: { mon: EVENING, tue: EVENING, wed: EVENING, thu: EVENING, fri: WEEKEND, sat: WEEKEND, sun: [["16:00", "24:00"]] },
  services: [
    { name: "Evening prescriptions", detail: "From the late surgery or the hospital, right up to closing time." },
    { name: "Night window", detail: "After 22:00 the door is locked. Ring, and we serve you through the window." },
    { name: "Quiet room", detail: "Ask for it if you would rather not talk at the counter." },
    { name: "Night shelf", detail: "Thermometers, plasters, nappies and feeding bottles, by the door." },
  ],
};
