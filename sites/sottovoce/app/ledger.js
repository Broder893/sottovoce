// The light side's records: what the AI read and what the pharmacies received.
import { $, el, time } from "./dom.js";
import { PHARMACIES } from "./pharmacies.js";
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

const block = (title, text, word) => [el("h4", { textContent: title }), el("pre", {}, ...marked(text, word))];

/** One request, message by message, then the body byte for byte. */
function requestText(body, word) {
  let parsed = {};
  try {
    parsed = JSON.parse(body);
  } catch {
    // Shown as sent, below.
  }
  const messages = (parsed.messages ?? []).flatMap(({ role, name, content, tool_calls: calls }) =>
    block(name ? `${role}: ${name}` : role, [content, calls && JSON.stringify(calls, null, 2)].filter(Boolean).join("\n"), word));
  const tools = parsed.tools ? block("tools it may call", JSON.stringify(parsed.tools, null, 2), word) : [];
  return [...messages, ...tools, ...block("The whole body, exactly as sent", body, word)];
}

function requestRow(entry, index, word) {
  const label = [el("span", { textContent: time(entry.at) }), el("span", { textContent: entry.agent || "agent" })];
  if (entry.stopped) return el("li", { className: "stopped" }, ...label, el("span", { textContent: "Stopped. It contained a medicine name, so it was not sent." }));
  const found = word ? placesOf(entry.body, word).length : 0;
  const details = el("details", {}, el("summary", {}, ...label, el("span", { textContent: word ? `found ${plural(found, "time")}` : plural(entry.names, "name") })));
  const fill = () => details.open && details.children.length === 1 && details.append(el("div", { className: "request" }, ...requestText(entry.body, word)));
  details.addEventListener("toggle", fill);
  return el("li", { id: `request-${index + 1}` }, details);
}

export function startLedger(log) {
  const list = $("requests");
  const word = () => $("log-search").value.trim();
  const totals = () => {
    const { sent, names, stopped } = log;
    $("name-count").textContent = names;
    $("name-count-text").textContent = `medicine name${names === 1 ? "" : "s"} in ${plural(sent.length, "request")}`;
    $("stopped-count").textContent = stopped;
    $("log-empty").hidden = log.entries.length > 0;
    const found = word() ? sent.map((e) => placesOf(e.body, word()).length) : [];
    $("log-found").textContent = word() ? `Found ${plural(found.reduce((a, b) => a + b, 0), "time")} in ${plural(sent.length, "request")}.` : "";
  };
  const showAll = () => {
    list.replaceChildren(...log.entries.map((entry, i) => requestRow(entry, i, word())));
    totals();
  };
  log.addEventListener("change", () => {
    const at = log.entries.length - 1;
    list.append(requestRow(log.entries[at], at, word())); // add, so an open request stays open
    totals();
  });
  $("log-search").addEventListener("input", showAll);
  showAll();

  search.addEventListener("change", showReceived);
  showReceived();
}

let shown = -1;
function showReceived() {
  if (search.sent.length === shown) return;
  shown = search.sent.length;
  $("envelopes").replaceChildren(...PHARMACIES.map(({ id, name }) => {
    const mine = search.sent.filter((s) => s.pharmacy === id).toReversed();
    return el("section", {}, el("h3", { textContent: name }), ...(mine.length ? mine.map((s) => envelope(s, name)) : [emptyEnvelope()]));
  }));
}

function envelope({ at, points, letter }, name) {
  if (points) return el("div", {}, el("p", { textContent: `${time(at)}: a search, ${points.length} points` }), el("ol", { className: "points" }, ...points.map((p) => el("li", {}, el("code", { textContent: p })))));
  return el("div", {}, el("p", { textContent: `${time(at)}: a reservation only ${name} can open` }), el("code", { className: "letter", textContent: JSON.stringify(letter) }));
}

const emptyEnvelope = () => el("div", {}, el("p", { textContent: "Nothing yet" }), el("ol", { className: "points blank", "aria-hidden": "true" }, ...Array.from({ length: 8 }, () => el("li"))));
