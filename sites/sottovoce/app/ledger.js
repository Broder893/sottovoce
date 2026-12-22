// The light side's records: what the AI read and what the pharmacies received.
import { $, el, exactTime, redraw } from "./dom.js";
import { findPharmacy, PHARMACIES } from "./pharmacies.js";
import { search } from "./search.js";

const plural = (n, word) => `${n} ${word}${n === 1 ? "" : "s"}`;

/** Where `word` appears in `text`, in any case. */
export function placesOf(text, word) {
  const [where, what] = [text.toLowerCase(), word.toLowerCase()];
  const places = [];
  if (what) for (let i = where.indexOf(what); i >= 0; i = where.indexOf(what, i + what.length)) places.push(i);
  return places;
}

function marked(text, word) {
  const parts = [];
  let from = 0;
  for (const at of placesOf(text, word)) {
    parts.push(text.slice(from, at), el("mark", { textContent: text.slice(at, at + word.length) }));
    from = at + word.length;
  }
  return [...parts, text.slice(from)];
}

const block = (title, text, word) => [el("h3", { textContent: title }), el("pre", {}, ...marked(text, word))];

const fold = (title, ...content) => el("details", { className: "fold" }, el("summary", { textContent: title }), ...content);

function read(body) {
  try {
    return JSON.parse(body);
  } catch {
    return {}; // shown as sent
  }
}

/** Where the new messages start: at the last question, or at the calls whose results came back. */
const firstNew = (messages) => Math.max(0, messages.findLastIndex((m) => m.role === "user" || m.role === "assistant"));

/** What made the agent ask the model: a question, or the tools that just returned. */
function reasonFor(body) {
  const { messages = [] } = read(body);
  const { tool_calls: calls } = messages[firstNew(messages)] ?? {};
  return calls ? `after: ${calls.map((c) => c.function.name.replace("website_", "").replaceAll("_", " ")).join(", ")}` : "a new question";
}

/** One request: what is new in it, then the rest folded, then the body byte for byte. */
function requestText(body, word) {
  const { messages = [], tools } = read(body);
  const show = ({ role, name, content, tool_calls: calls }) =>
    block(name ? `${role}: ${name}` : role, [content, calls && JSON.stringify(calls, null, 2)].filter(Boolean).join("\n"), word);
  const start = firstNew(messages);
  return [
    ...messages.slice(start).flatMap(show),
    ...(start ? [fold("Instructions and earlier messages", ...messages.slice(0, start).flatMap(show))] : []),
    ...(tools ? [fold("Tools it may call", el("pre", {}, ...marked(JSON.stringify(tools, null, 2), word)))] : []),
    fold("The whole body, exactly as sent", el("pre", {}, ...marked(body, word))),
  ];
}

/** `open` holds the indexes of the requests the visitor opened. The first match opens by itself. */
function requestRow(entry, index, word, open, isFirst = false) {
  const label = [el("span", { textContent: exactTime(entry.at) }), el("span", { textContent: entry.agent || "agent" })];
  if (entry.stopped) return el("li", { className: "stopped" }, ...label, el("span", { textContent: "Stopped. It contained a medicine name, so it was not sent." }));
  label[1].append(el("small", { textContent: reasonFor(entry.body) }));
  const found = word ? placesOf(entry.body, word).length : 0;
  const details = el("details", { open: isFirst || open.has(index) }, el("summary", {
    onclick: () => (details.open ? open.delete(index) : open.add(index)), // before it opens or closes
  }, ...label, el("span", { textContent: word ? `found ${plural(found, "time")}` : plural(entry.names, "name") })));
  const fill = () => details.open && details.children.length === 1 && details.append(el("div", { className: "request" }, ...requestText(entry.body, word)));
  details.addEventListener("toggle", fill);
  fill();
  return el("li", {}, details);
}

/** Scroll to the first match inside the list, below its request's summary. The page stays put. */
function showMark(list) {
  const mark = list.querySelector("mark");
  if (!mark) return;
  mark.closest(".fold")?.setAttribute("open", "");
  const { offsetHeight } = mark.closest("li").querySelector("summary");
  for (const [box, above] of [[mark.closest("pre"), 40], [list, offsetHeight + 40]]) box.scrollTop += mark.getBoundingClientRect().top - box.getBoundingClientRect().top - above;
}

export function startLedger(log) {
  const list = $("requests");
  const open = new Set();
  const word = () => $("log-search").value.trim();
  const totals = () => {
    const { sent, names, stopped } = log;
    $("name-count").textContent = names || "No";
    $("name-count-text").textContent = `medicine name${names === 1 ? "" : "s"}`;
    $("request-count").textContent = `in ${plural(sent.length, "request")} to the AI`;
    $("stopped-count").textContent = stopped;
    $("log-empty").hidden = log.entries.length > 0;
    const found = word() ? sent.map((e) => placesOf(e.body, word()).length) : [];
    $("log-found").textContent = word() ? `Found ${plural(found.reduce((a, b) => a + b, 0), "time")} in ${plural(sent.length, "request")}.` : "";
  };
  const showAll = () => {
    const first = word() ? log.entries.findIndex((e) => !e.stopped && placesOf(e.body, word()).length > 0) : -1;
    list.replaceChildren(...log.entries.map((entry, i) => requestRow(entry, i, word(), open, i === first)));
    showMark(list);
    totals();
  };
  log.addEventListener("change", () => {
    const at = log.entries.length - 1;
    list.append(requestRow(log.entries[at], at, word(), open)); // add, so an open request stays open
    totals();
  });
  $("log-search").addEventListener("input", showAll);
  showAll();

  search.addEventListener("change", showReceived);
  showReceived();
}

const showReceived = () => redraw($("envelopes"), search.sent.length, () => PHARMACIES.map(({ id, name }) => {
  const mine = search.sent.filter((s) => s.pharmacy === id).toReversed();
  return el("section", {}, el("h3", { textContent: name }), ...(mine.length ? mine.map(envelope) : [emptyEnvelope()]));
}));

function envelope({ at, points, letter, reader }) {
  if (points) return el("div", {}, el("p", { textContent: `${exactTime(at)}: a search, ${points.length} points` }), el("ol", { className: "points" }, ...points.map((p) => el("li", {}, el("code", { textContent: p })))));
  return el("div", {}, el("p", { textContent: `${exactTime(at)}: a reservation only ${findPharmacy(reader).name} can open` }), el("code", { className: "letter", textContent: JSON.stringify(letter) }));
}

const emptyEnvelope = () => el("div", {}, el("p", { textContent: "Nothing yet" }), el("ol", { className: "points blank", "aria-hidden": "true" }, ...Array.from({ length: 8 }, () => el("li"))));
