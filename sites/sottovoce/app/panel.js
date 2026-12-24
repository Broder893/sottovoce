// The dark side: the picker, the numbered list, the results, the reservations and the lost codes.
import { CATALOGUE } from "../kit/catalogue.js";
import { reserveWithoutAi, searchWithoutAi } from "./direct.js";
import { $, el, redraw, shortTime } from "./dom.js";
import { findNames } from "./names.js";
import { findPharmacy, PHARMACIES } from "./pharmacies.js";
import { howToReserve, MAX_ITEMS, search, visitTime } from "./search.js";

const AVAILABILITY = { now: "In stock now", tomorrow: "Can be ordered for tomorrow", not_listed: "Not listed", silent: "No answer", not_asked: "Not asked" };
const note = (text) => ($("panel-note").textContent = text);
const count = (n, one, many) => (n === 1 ? `1 ${one}` : `${n || "no"} ${many}`);
const listNumbers = (n) => (n === 1 ? "item 1" : `items ${Array.from({ length: n - 1 }, (_, i) => i + 1).join(", ")} and ${n}`);

let options = []; // medicines shown under the search box
let active = -1;
let typing; // the pause after which the number of matches is announced
let chat; // chatWith() in chat.js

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
  if (rows.length === 0) rows.push(el("li", { className: "none", role: "option", "aria-disabled": "true", textContent: suggest(typed).length ? "Already on your list." : "Not in this demonstration's catalogue. Try the generic name." }));
  $("medicine-options").replaceChildren(...rows);
  toggleOptions(true);
}

const countOptions = () => note(options.length ? `${count(options.length, "match", "matches")}. Use the arrow keys, then Enter.` : suggest($("medicine").value).length ? "Already on your list." : "No match in this catalogue.");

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
  if (cleared) hideNews();
  note(!ok ? reason : cleared ? "Your list changed, so the earlier results were cleared. Ask again." : `Added as item ${search.list.length}.`);
}

function remove({ id, item }) {
  const last = item === search.list.length;
  const { ok, reason, cleared } = search.remove(id);
  if (!ok) return note(reason);
  if (cleared) hideNews();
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
  const key = `${row.pharmacy}-${medicine.item}`;
  const shop = el("span", { className: "shop", textContent: row.name });
  if (row.hours) shop.append(el("small", { textContent: `At ${shortTime(row.at)}: ${row.hours[0].toLowerCase()}${row.hours.slice(1)}` }));
  const line = el("li", { className: availability }, shop, el("span", { className: "state", textContent: AVAILABILITY[availability] }));
  if (search.isReserved(row.pharmacy, medicine.id)) line.append(el("span", { className: "reserved", textContent: "Reserved", tabIndex: -1, "data-key": key }));
  else if (availability === "now" || availability === "tomorrow") {
    const ask = `Reserve item ${medicine.item} at ${row.name}.`;
    line.append(el("button", { type: "button", onclick: () => reserve(row.pharmacy, medicine.item), "aria-label": ask, "data-key": key }, "Reserve"));
  }
  return line;
}

function showResults() {
  const rows = search.results();
  const { list, reservations } = search;
  $("results").hidden = !rows;
  redraw($("results-rows"), [rows, reservations], () => !rows ? [] : [
    ...list.map((m) => el("section", {},
      el("h3", {}, el("span", { className: "tag", textContent: `item ${m.item}` }), ` ${m.name} `, el("small", { textContent: m.form })),
      el("ul", {}, ...rows.map((row) => resultRow(m, row))))),
    ...(search.direct ? [el("p", { className: "small", textContent: `No AI was used: this page asked the pharmacies itself.${chat.keyless() ? " Reserve opens that pharmacy's own window, the only place where the name is read." : ""}` })] : []),
    el("p", { className: "small", textContent: "“Not listed” is all a pharmacy's answer says: it never gives a reason." }),
  ]);
}

/** The visit the page planned for the agents' question, with the names they do not get. */
function showVisit() {
  const { visit, list } = search;
  $("visit").hidden = !visit;
  const name = (item) => list[item - 1]?.name;
  const stop = (s) => el("li", {}, el("strong", { textContent: `${s.name}: ${visitTime(s.from)} to ${visitTime(s.to)}` }), el("span", { textContent: s.items.map(name).join(", ") }), el("small", { textContent: howToReserve(s) }));
  redraw($("visit-rows"), visit, () => {
    if (!visit) return [];
    const { stops, missing, nearest } = visit;
    const shown = stops.length ? stops : nearest?.stops ?? [];
    return [
      ...(stops.length ? [] : [el("p", { textContent: shown.length ? "Nothing fits the time you gave. The first visit that works:" : "No pharmacy that answered can be visited for this list in the next 3 days." })]),
      el("ol", {}, ...shown.map(stop)),
      ...(stops.length && missing.length ? [el("p", { textContent: `No stop then for: ${missing.map(name).join(", ")}.` })] : []),
    ];
  });
}

const medicineText = (id) => {
  const { name, form } = CATALOGUE.find((m) => m.id === id);
  return `${name}, ${form}`;
};

function showReservations() {
  const { reservations } = search;
  $("reservations").hidden = reservations.length === 0;
  redraw($("tickets"), reservations, () => reservations.toReversed().map(({ id, text, ended }) => {
    const [code, ...rest] = text.split(" · ");
    return el("div", { className: ended ? "ticket ended" : "ticket" },
      ...(ended ? [el("p", {}, el("strong", { textContent: "This hold has ended" }))] : []),
      el("p", { className: "code", textContent: code }),
      el("p", { textContent: medicineText(id) }),
      el("p", { textContent: rest.join(" · ") }));
  }));
}

function showLost() {
  const { lost } = search;
  $("lost").hidden = lost.length === 0;
  redraw($("lost-rows"), lost, () => lost.map(({ id, pharmacy }) => {
    const { name } = findPharmacy(pharmacy);
    return el("div", { className: "ticket" },
      el("p", {}, el("strong", { textContent: medicineText(id) })),
      el("p", { textContent: `${name} may be holding it.` }),
      el("button", { type: "button", onclick: () => reserveAgain(id, pharmacy), "aria-label": `Reserve again at ${name}: ${medicineText(id)}`, "data-key": `${pharmacy}-${id}` }, "Reserve again"));
  }));
}

/** The list may have changed since: the item goes back on it, because the assistant needs a number. */
function reserveAgain(id, pharmacy) {
  const missing = !chat.keyless() && chat.ready();
  if (missing) return note(missing);
  const item = () => search.list.find((m) => m.id === id)?.item;
  const { reason } = item() ? {} : search.add(id);
  if (reason) return note(reason);
  reserve(pharmacy, item());
}

let watching;
/** Take away the bar that points to something new. */
export function hideNews() {
  watching?.disconnect();
  $("news").hidden = true;
}

/** A new message starts, so what was said about the last one goes. */
export function clearNews() {
  hideNews();
  $("direct").hidden = true;
  note("");
}

/** Say that something arrived. Until its first block has been in view, a bar in the chat points to it. */
function arrived(section, text, button) {
  hideNews();
  note(text);
  $("news-text").textContent = text;
  $("news-show").textContent = button;
  $("news-show").onclick = () => {
    const title = $(section).querySelector("h2, h3");
    hideNews();
    title.scrollIntoView();
    title.focus({ preventScroll: true });
  };
  watching = new IntersectionObserver(([{ intersectionRatio: seen }]) => {
    if (seen > 0.98) return hideNews();
    const messages = $("ns-msgs");
    const atEnd = messages.scrollHeight - messages.scrollTop - messages.clientHeight < 40;
    $("news").hidden = false;
    if (atEnd) messages.scrollTop = messages.scrollHeight; // the bar takes some of their room
  }, { rootMargin: "-50px 0px 0px", threshold: 0.99 }); // below the labels
  watching.observe($(section).querySelector("section, .ticket") ?? $(section));
}

/** What to say when results arrive: what was found, and which pharmacies are missing from it. */
export function resultsText(items, rows) {
  const pharmacies = (n) => count(n, "pharmacy", "pharmacies");
  const [answered, silent, skipped] = [rows.filter((r) => r.answered), rows.filter((r) => r.asked && !r.answered).length, rows.filter((r) => !r.asked).length];
  if (skipped === rows.length) return "No pharmacy was asked.";
  if (answered.length === 0) return "No pharmacy answered. Try again later.";
  const found = items.map((item) => `item ${item} at ${pharmacies(answered.filter((r) => r.items[item - 1].availability !== "not_listed").length)}`);
  return [
    `Results are in: ${found.join(", ")}.`,
    silent && `${pharmacies(silent)} did not answer.`,
    skipped && `${pharmacies(skipped)} ${skipped === 1 ? "was" : "were"} not asked.`,
  ].filter(Boolean).join(" ");
}

const known = { results: 0, reservations: 0, lost: 0 }; // when, or how many
function isNew(what, value) {
  if (value <= known[what]) return false;
  known[what] = value;
  return true;
}

function announce() {
  const { list, reservations, lost } = search;
  const rows = search.results() ?? [];
  if (isNew("results", Math.max(0, ...rows.map((r) => r.at)))) arrived("results", resultsText(list.map((m) => m.item), rows), "Show them");
  if (isNew("reservations", reservations.length)) arrived("reservations", "Reserved. Your code is in your private list.", "Show it");
  if (isNew("lost", Math.max(0, ...lost.map((l) => l.lostAt)))) arrived("lost", "No code came back, so a pack may be on hold. Your private list says what to do.", "Show it");
}

/** Ask through the chat. What is missing is said next to the button that was pressed. */
function say(text) {
  const missing = chat.ready();
  if (!missing) chat.send(text);
  note(missing);
}

/** Reserve through the assistant, or without it when there is none. */
async function reserve(pharmacy, item) {
  if (!chat.keyless()) return say(`Reserve item ${item} at ${findPharmacy(pharmacy).name}.`);
  note("Check the item in the pharmacy's window, then confirm or close it there.");
  const problem = await reserveWithoutAi(pharmacy, item);
  if (problem) note(problem);
}

/** Without a key: say which sites the page would contact, and what the visitor can choose. */
function offerDirect(open) {
  $("direct").hidden = !open;
  $("direct-title").textContent = "Ask without the assistant?";
  $("direct-why").textContent = "The assistant needs an AI key. Without one, this page can ask these sites itself:";
  $("direct-connect").hidden = !chat.keyless() || !chat.canConnect();
  $("ask").setAttribute("aria-expanded", String(open));
  if (open) $("direct-title").focus();
}

/** The assistant ran out of time, or failed, before anybody saw an answer. */
export function offerAfterFailure() {
  $("direct").hidden = false;
  $("direct-title").textContent = "The assistant did not finish";
  $("direct-why").textContent = "Some AI models are slow. This page can ask these sites itself:";
  $("direct-connect").hidden = true;
  arrived("direct", "The assistant did not finish. This page can ask the pharmacies itself.", "Show how");
}

/** The assistant ran out of time, or failed, but pharmacies had answered: the page opened that itself. */
export function showAfterFailure() {
  const rows = search.results();
  if (!rows?.some((r) => r.answered)) return offerAfterFailure();
  arrived("results", `The assistant did not finish, but the answers are here. ${resultsText(search.list.map((m) => m.item), rows)}`, "Show them");
}

async function askWithoutAi() {
  const missing = !chat.keyless() && chat.ready();
  if (missing) return note(missing);
  hideNews();
  offerDirect(false);
  $("ask").focus();
  note("Asking the three pharmacies…");
  const problem = await searchWithoutAi();
  if (problem) note(problem);
}

function askAll() {
  if (search.list.length > 0) return chat.keyless() ? offerDirect(true) : say(`Who has ${listNumbers(search.list.length)}?`);
  const missing = !chat.keyless() && chat.ready();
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

export function startPanel(sendToChat) {
  chat = sendToChat;
  const box = $("medicine");
  box.addEventListener("input", onInput);
  box.addEventListener("click", showOptions);
  box.addEventListener("keydown", onKey);
  box.addEventListener("blur", () => toggleOptions(false));
  $("medicine-options").addEventListener("mousedown", (event) => event.preventDefault()); // keep focus in the box
  $("ask").addEventListener("click", askAll);
  $("direct-ask").addEventListener("click", askWithoutAi);
  $("direct-connect").addEventListener("click", () => (offerDirect(false), chat.connect()));
  $("direct-cancel").addEventListener("click", () => (offerDirect(false), $("ask").focus()));
  $("direct-shops").replaceChildren(...PHARMACIES.map(({ name, origin }) => el("li", {}, name, " ", el("small", { textContent: new URL(origin).host }))));
  // The list and the chat each stay in view beside the other. When one is taller than the window, its end does.
  const height = new ResizeObserver((all) => all.forEach(({ target }) => target.style.setProperty("--height", `${target.offsetHeight}px`)));
  for (const id of ["stay", "assistant"]) height.observe($(id));
  const show = () => {
    showList();
    showResults();
    showVisit();
    showReservations();
    showLost();
    announce();
  };
  search.addEventListener("change", show);
  setInterval(show, 30_000); // a hold ends while the page is open
  showList();
}
