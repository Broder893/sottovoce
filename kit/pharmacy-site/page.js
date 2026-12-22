// Fills index.html from shop.js, and keeps the open or closed state right while the page is open.
//
//   data-fill="name"   the element's text. Also: address, phone, tagline, brandNote, now, status,
//                      hoursToday. A link with data-fill="phone" gets its tel: address too.
//   data-week          a <dl>: one group per day with its hours, and a bar the style sheet may draw
//   data-bars          the same bars alone, for a picture of the week. Hidden from screen readers
//   data-services      a <ul>: each service with its detail
//   data-sottovoce     a link to the site that may reserve here
//
// Each bar has --from and --to, in hours after midnight. <html> gets data-open and --now.
import { hourNow, week } from "./hours.js";
import { pharmacyInfo } from "./pharmacy.js";
import { SHOP } from "./shop.js";

const all = (selector) => document.querySelectorAll(selector);

function el(tag, className, ...children) {
  const node = Object.assign(document.createElement(tag), { className });
  node.append(...children);
  return node;
}

/** "09:00 to 13:00" with spaces that do not end a line. */
const unbroken = (hours) => hours.replaceAll(" to ", "\u00a0to\u00a0");

const bar = ({ ranges }) =>
  el("span", "bar", ...ranges.map(([from, to]) => {
    const part = el("i", "");
    part.style.setProperty("--from", from / 60);
    part.style.setProperty("--to", to / 60);
    return part;
  }));

function dayGroup(day) {
  const drawing = el("dd", "drawing", bar(day));
  drawing.ariaHidden = "true";
  const group = el("div", "day", el("dt", "", day.name), el("dd", "times", unbroken(day.hours)), drawing);
  if (day.today) group.querySelector("dt").append(el("span", "today", "today"));
  return group;
}

function dayColumn(day) {
  return el("div", "day", bar(day), el("span", "initial", day.name.slice(0, 3)));
}

function draw() {
  const now = Date.now();
  const facts = { ...SHOP, ...pharmacyInfo(now) };
  facts.hoursToday = unbroken(facts.hoursToday);
  for (const node of all("[data-fill]")) {
    const text = facts[node.dataset.fill];
    if (node.textContent !== text) node.textContent = text; // so that a status region speaks only on a change
    if (node.dataset.fill === "phone" && node.tagName === "A") node.href = `tel:${SHOP.phone}`;
  }
  const days = week(now, SHOP);
  for (const [selector, make] of [["[data-week]", dayGroup], ["[data-bars]", dayColumn]]) {
    for (const node of all(selector)) {
      node.replaceChildren(...days.map(make));
      days.forEach((day, i) => node.children[i].toggleAttribute("data-today", day.today));
    }
  }
  document.documentElement.toggleAttribute("data-open", facts.open);
  document.documentElement.style.setProperty("--now", hourNow(now, SHOP));
}

for (const list of all("[data-services]")) {
  list.replaceChildren(...SHOP.services.map(({ name, detail }) => el("li", "", el("strong", "", name), " ", el("span", "", detail))));
}
for (const link of all("[data-sottovoce]")) link.href = `${SHOP.callers[0]}/`;
draw();
setInterval(draw, 30_000);
