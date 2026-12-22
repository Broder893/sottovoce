// The dark side: the picker, the numbered list, the results and the reservations.
import { CATALOGUE } from "../kit/catalogue.js";
import { $, el, time } from "./dom.js";
import { findNames } from "./names.js";
import { findPharmacy } from "./pharmacies.js";
import { MAX_ITEMS, search } from "./search.js";

const AVAILABILITY = { now: "Available today", tomorrow: "Can be ordered for tomorrow", not_listed: "Not listed" };
const note = (text) => ($("panel-note").textContent = text);
const listNumbers = (n) => (n === 1 ? "item 1" : `items ${Array.from({ length: n - 1 }, (_, i) => i + 1).join(", ")} and ${n}`);

let options = []; // medicines shown under the search box
let active = -1;
let send; // puts a message in the chat; returns what is missing, or ""

/** Medicines that fit what was typed, close spellings included. */
export function suggest(typed, picked = []) {
  const words = typed.toLowerCase().split(/\s+/).filter(Boolean);
  const free = CATALOGUE.filter((m) => !picked.includes(m.id));
  const exact = free.filter((m) => words.every((w) => `${m.name} ${m.form}`.toLowerCase().includes(w)));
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

function toggleOptions(open) {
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
    if (active >= 0 || options.length === 1) pick(options[Math.max(active, 0)]);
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
  const { cleared } = search.remove(id);
  note([`Item ${item} removed.`, last ? "" : "The items after it have new numbers.", cleared ? "The earlier results were cleared, because they used the old list." : ""].filter(Boolean).join(" "));
  $("medicine").focus();
}

let shown;
function showList() {
  const { list } = search;
  if (shown === String(list.map((m) => m.id))) return; // a redraw would move the focus and the tags
  shown = String(list.map((m) => m.id));
  $("picks").replaceChildren(...list.map((m) =>
    el("li", {},
      el("span", { className: "medicine" }, el("strong", { textContent: m.name }), el("small", { textContent: m.form })),
      el("button", { type: "button", className: "quiet", onclick: () => remove(m), "aria-label": `Remove item ${m.item}, ${m.name} ${m.form}` }, "Remove"),
      el("span", { className: "tag", textContent: `item ${m.item}` }))));
  $("picks-empty").hidden = list.length > 0;
  $("medicine").placeholder = list.length === MAX_ITEMS ? "Your list is full" : "Start with the generic name";
}

const reserved = (medicine, pharmacy) => search.reservations.some((r) => r.id === medicine.id && r.pharmacy === pharmacy);

function resultRow(medicine, row) {
  const availability = row.answered ? row.items[medicine.item - 1].availability : row.asked ? "silent" : "not_asked";
  const text = AVAILABILITY[availability] ?? (row.asked ? "No answer" : "Not asked");
  const line = el("li", { className: availability }, el("span", { className: "shop", textContent: row.name }), el("span", { className: "state", textContent: text }));
  if (reserved(medicine, row.pharmacy)) line.append(el("span", { className: "reserved", textContent: "Reserved" }));
  else if (availability === "now" || availability === "tomorrow") {
    const ask = `Reserve item ${medicine.item} at ${row.name}.`;
    line.append(el("button", { type: "button", onclick: () => say(ask), "aria-label": ask }, "Reserve"));
  }
  return line;
}

function showResults() {
  const rows = search.results();
  if (!rows) return $("results").replaceChildren();
  const at = Math.max(...rows.map((r) => r.at));
  $("results").replaceChildren(
    el("h2", { textContent: "Who has it" }),
    ...search.list.map((m) => el("section", {},
      el("h3", {}, el("span", { className: "tag", textContent: `item ${m.item}` }), ` ${m.name} `, el("small", { textContent: m.form })),
      el("ul", {}, ...rows.map((row) => resultRow(m, row))))),
    el("p", { className: "small", textContent: `Opened on this page at ${time(at)}. “Not listed” is all a pharmacy's answer says: it never gives a reason.` }));
}

function showReservations() {
  if (search.reservations.length === 0) return $("reservations").replaceChildren();
  $("reservations").replaceChildren(
    el("h2", { textContent: "Reserved for you" }),
    ...search.reservations.toReversed().map(({ id, text }) => {
      const [code, ...rest] = text.split(" · ");
      const medicine = CATALOGUE.find((m) => m.id === id);
      return el("div", { className: "ticket" },
        el("p", { className: "code", textContent: code }),
        el("p", { textContent: medicine ? `${medicine.name}, ${medicine.form}` : "" }),
        el("p", { textContent: rest.join(" · ") }));
    }),
    el("p", { className: "small", textContent: "The assistant does not get the code. Write it down: it is gone when you close or reload this page. Bring your prescription if you need one." }));
}

/** Ask through the chat. What is missing is shown here, next to the button that was pressed. */
const say = (text) => note(send(text));

function askAll() {
  if (search.list.length === 0) {
    note("Pick a medicine first.");
    return $("medicine").focus();
  }
  return say(`Who has ${listNumbers(search.list.length)}?`);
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

export function warnLostCode({ id }) {
  note(`The assistant stopped before it passed on a code. If you confirmed in the window of ${findPharmacy(id).name}, it may be holding your item: ask there.`);
}

export function startPanel(sendToChat) {
  send = sendToChat;
  const box = $("medicine");
  box.addEventListener("input", () => (box.value.trim() ? showOptions() : toggleOptions(false)));
  box.addEventListener("click", showOptions);
  box.addEventListener("keydown", onKey);
  box.addEventListener("blur", () => toggleOptions(false));
  $("medicine-options").addEventListener("mousedown", (event) => event.preventDefault()); // keep focus in the box
  $("ask").addEventListener("click", askAll);
  search.addEventListener("change", () => {
    showList();
    showResults();
    showReservations();
  });
  showList();
}
