// The dark side: the picker, the numbered list, the results and the reservations.
import { CATALOGUE } from "../kit/catalogue.js";
import { $, el, redraw, time } from "./dom.js";
import { findNames } from "./names.js";
import { MAX_ITEMS, search } from "./search.js";

const AVAILABILITY = { now: "In stock now", tomorrow: "Can be ordered for tomorrow", not_listed: "Not listed", silent: "No answer", not_asked: "Not asked" };
const note = (text) => ($("panel-note").textContent = text);
const count = (n, one, many) => (n === 1 ? `1 ${one}` : `${n || "no"} ${many}`);
const listNumbers = (n) => (n === 1 ? "item 1" : `items ${Array.from({ length: n - 1 }, (_, i) => i + 1).join(", ")} and ${n}`);

let options = []; // medicines shown under the search box
let active = -1;
let typing; // the pause after which the number of matches is announced
let chat; // {ready(), send(text)}: ready returns what is missing, or ""

/** Medicines that fit what was typed, close spellings included. */
export function suggest(typed, picked = []) {
  const words = typed.toLowerCase().split(/\s+/).filter(Boolean);
  const free = CATALOGUE.filter((m) => !picked.includes(m.id));
  const exact = free.filter((m) => words.every((w) => [m.name, m.form, ...(m.also ?? [])].join(" ").toLowerCase().includes(w)));
  if (exact.length > 0) return exact;
  const near = new Set(findNames(typed).map((hit) => hit.name));
  return free.filter((m) => near.has(m.name));
}

function showOptions() {
  const typed = $("medicine").value;
  options = suggest(typed, search.list.map((m) => m.id));
  active = -1;
  const rows = options.map((m, i) => el("li", { id: `option-${i}`, role: "option", "aria-selected": "false", onclick: () => pick(m) }, el("span", { textContent: m.name }), el("small", { textContent: m.form })));
  if (rows.length === 0) rows.push(el("li", { className: "none", role: "option", "aria-disabled": "true", textContent: "Not in this demonstration's catalogue. Try the generic name." }));
  $("medicine-options").replaceChildren(...rows);
  toggleOptions(true);
}

const countOptions = () => note(options.length ? `${count(options.length, "match", "matches")}. Use the arrow keys, then Enter.` : "No match in this catalogue.");

function onInput() {
  const typed = $("medicine").value.trim() !== "";
  if (typed) showOptions();
  else toggleOptions(false);
  clearTimeout(typing);
  if (typed) typing = setTimeout(countOptions, 400);
}

function toggleOptions(open) {
  if (!open) clearTimeout(typing);
  $("medicine-options").hidden = !open;
  $("medicine").setAttribute("aria-expanded", String(open));
  if (!open) $("medicine").removeAttribute("aria-activedescendant");
}

function moveTo(index) {
  if (options.length === 0) return;
  active = (index + options.length) % options.length;
  $("medicine-options").querySelectorAll('[role="option"]').forEach((row, i) => row.setAttribute("aria-selected", String(i === active)));
  $("medicine").setAttribute("aria-activedescendant", `option-${active}`);
  const [menu, row] = [$("medicine-options"), $(`option-${active}`)];
  // Not scrollIntoView, which would move the page too.
  menu.scrollTop = Math.min(Math.max(menu.scrollTop, row.offsetTop + row.offsetHeight - menu.clientHeight), row.offsetTop);
}

function onKey(event) {
  if (event.isComposing) return;
  const open = !$("medicine-options").hidden;
  if (event.key === "ArrowDown" || event.key === "ArrowUp") {
    event.preventDefault();
    if (!open) showOptions();
    moveTo(event.key === "ArrowDown" ? active + 1 : active < 0 ? -1 : active - 1);
  } else if (event.key === "Enter" && open) {
    event.preventDefault();
    if (active >= 0 || options.length === 1) return pick(options[Math.max(active, 0)]);
    moveTo(0);
    countOptions();
  } else if (event.key === "Escape") toggleOptions(false);
}

function pick(medicine) {
  const { ok, reason, cleared } = search.add(medicine.id);
  toggleOptions(false);
  if (ok) $("medicine").value = "";
  note(!ok ? reason : cleared ? "Your list changed, so the earlier results were cleared. Ask again." : `Added as item ${search.list.length}.`);
}

function remove({ id, item }) {
  const last = item === search.list.length;
  const { ok, reason, cleared } = search.remove(id);
  if (!ok) return note(reason);
  note([`Item ${item} removed.`, last ? "" : "The items after it have new numbers.", cleared ? "The earlier results were cleared, because they used the old list." : ""].filter(Boolean).join(" "));
  $("medicine").focus();
}

function showList() {
  const { list, locked } = search;
  redraw($("picks"), list.map((m) => m.id), () => list.map((m) =>
    el("li", {},
      el("span", { className: "medicine" }, el("strong", { textContent: m.name }), el("small", { textContent: m.form })),
      el("button", { type: "button", className: "quiet", onclick: () => remove(m), "aria-label": `Remove item ${m.item}, ${m.name} ${m.form}` }, "Remove"),
      el("span", { className: "tag", textContent: `item ${m.item}` }))));
  $("picks-empty").hidden = list.length > 0;
  $("medicine").placeholder = list.length === MAX_ITEMS ? "Your list is full" : "Start with the generic name";
  $("locked").hidden = !locked;
  // aria-disabled, not disabled, so that the keyboard focus stays and a press says why.
  for (const control of [$("medicine"), ...$("picks").querySelectorAll("button")]) control.setAttribute("aria-disabled", String(locked));
}

function resultRow(medicine, row) {
  const availability = row.answered ? row.items[medicine.item - 1].availability : row.asked ? "silent" : "not_asked";
  const [key, unsure] = [`${row.pharmacy}-${medicine.item}`, search.isUnsure(row.pharmacy, medicine.id)];
  const shop = el("span", { className: "shop", textContent: row.name });
  if (row.hours) shop.append(el("small", { textContent: row.hours }));
  const line = el("li", { className: availability }, shop, el("span", { className: "state", textContent: AVAILABILITY[availability] }));
  if (search.isReserved(row.pharmacy, medicine.id)) line.append(el("span", { className: "reserved", textContent: "Reserved", tabIndex: -1, "data-key": key }));
  else if (unsure || availability === "now" || availability === "tomorrow") {
    const ask = `Reserve item ${medicine.item} at ${row.name}.`;
    line.append(el("button", { type: "button", onclick: () => say(ask), "aria-label": ask, "data-key": key }, "Reserve"));
  }
  if (unsure) line.append(el("p", { className: "unsure", textContent: mayHold(row) }));
  return line;
}

const mayHold = ({ name }) => `${name} may be holding it. Press Reserve again: you will get the same code, not a second pack.`;

function showResults() {
  const rows = search.results();
  const { list, reservations } = search;
  $("results").hidden = !rows;
  redraw($("results-rows"), [rows, reservations, rows && list.map((m) => rows.map((r) => search.isUnsure(r.pharmacy, m.id)))], () => !rows ? [] : [
    ...list.map((m) => el("section", {},
      el("h3", {}, el("span", { className: "tag", textContent: `item ${m.item}` }), ` ${m.name} `, el("small", { textContent: m.form })),
      el("ul", {}, ...rows.map((row) => resultRow(m, row))))),
    el("p", { className: "small", textContent: `Opened on this page at ${time(latest(rows))}. “Not listed” is all a pharmacy's answer says: it never gives a reason.` }),
  ]);
}

const latest = (rows) => Math.max(...rows.map((r) => r.at));

function showReservations() {
  const { reservations } = search;
  $("reservations").hidden = reservations.length === 0;
  $("their-time").textContent = `At the pharmacy it is now ${time(Date.now())}.`;
  redraw($("tickets"), reservations, () => reservations.toReversed().map(({ id, text }) => {
    const [code, ...rest] = text.split(" · ");
    const { name, form } = CATALOGUE.find((m) => m.id === id);
    return el("div", { className: "ticket" },
      el("p", { className: "code", textContent: code }),
      el("p", { textContent: `${name}, ${form}` }),
      el("p", { textContent: rest.join(" · ") }));
  }));
}

let watching;
/** Say that something arrived. While its heading is out of view, a bar in the chat points to it. */
function arrived(section, text, button) {
  note(text);
  const title = $(section).querySelector("h2");
  $("news-text").textContent = text;
  $("news-show").textContent = button;
  $("news-show").onclick = () => {
    title.scrollIntoView();
    title.focus({ preventScroll: true });
  };
  watching?.disconnect();
  watching = new IntersectionObserver(([{ isIntersecting: seen }]) => {
    $("news").hidden = seen;
    if (seen) watching.disconnect();
  }, { rootMargin: "-50px 0px -120px" }); // below the labels, and with something under it
  watching.observe(title);
}

let [openedAt, tickets] = [0, 0];
function announce() {
  const { list, reservations } = search;
  const rows = search.results();
  if (!rows) $("news").hidden = true;
  if (rows && latest(rows) !== openedAt) {
    openedAt = latest(rows);
    const found = list.map(({ item }) => `item ${item} at ${count(rows.filter((r) => r.answered && r.items[item - 1].availability !== "not_listed").length, "pharmacy", "pharmacies")}`);
    arrived("results", `Results are in: ${found.join(", ")}.`, "Show them");
  }
  if (reservations.length !== tickets) {
    tickets = reservations.length;
    arrived("reservations", "Reserved. Your code is in your private list.", "Show it");
  }
}

/** Ask through the chat. What is missing is said next to the button that was pressed. */
function say(text) {
  const missing = chat.ready();
  if (!missing) chat.send(text);
  note(missing);
}

function askAll() {
  if (search.list.length > 0) return say(`Who has ${listNumbers(search.list.length)}?`);
  const missing = chat.ready();
  note(missing || "Pick a medicine first.");
  if (!missing) $("medicine").focus();
}

/** Put a name in the search box, as the chat check does. It shows only on this side. */
export function prefill(name) {
  $("medicine").value = name;
}

export function openPicker() {
  $("medicine").focus();
  $("medicine").scrollIntoView({ block: "center" });
  showOptions();
}

export const warnLostCode = (pharmacy) => note(mayHold(pharmacy));

export function startPanel(sendToChat) {
  chat = sendToChat;
  const box = $("medicine");
  box.addEventListener("input", onInput);
  box.addEventListener("click", showOptions);
  box.addEventListener("keydown", onKey);
  box.addEventListener("blur", () => toggleOptions(false));
  $("medicine-options").addEventListener("mousedown", (event) => event.preventDefault()); // keep focus in the box
  $("ask").addEventListener("click", askAll);
  // The list stays in view beside the chat. When it is taller than the window, its end does.
  new ResizeObserver(([{ target }]) => target.style.setProperty("--height", `${target.offsetHeight}px`)).observe($("stay"));
  search.addEventListener("change", () => {
    showList();
    showResults();
    showReservations();
    announce();
  });
  showList();
}
