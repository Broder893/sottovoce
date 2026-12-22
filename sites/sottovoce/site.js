// Starts the page, then the assistant. The page works without the assistant.
import { $ } from "./app/dom.js";
import { startGuard } from "./app/guard.js";
import { startLedger } from "./app/ledger.js";
import { replaceNames } from "./app/names.js";
import { openPicker, prefill, startPanel, warnLostCode } from "./app/panel.js";
import { findPharmacy, PHARMACIES } from "./app/pharmacies.js";
import { RequestLog } from "./app/request-log.js";
import { search } from "./app/search.js";

const GREETING = "Pick your medicines in the private list, then ask me who has them. I only see their numbers, so please don't tell me their names. I can also reserve one, and ask a pharmacy about its opening hours.";

const log = new RequestLog();
window.fetch = log.wrap(window.fetch.bind(window)); // before the runtime loads

let engine = null;
let failed = false;

/** The same test as the runtime's "API key required" badge. */
const needsKey = () => !engine.mockLLM && !engine.publisherFundedLLM && (!engine.byokKey || engine.byokKey === "demo");

/** Send a message through the chat box. Returns what is missing, or "" when it went. */
function sendToChat(text) {
  if (failed) {
    $("pharmacies").scrollIntoView();
    return "The assistant could not load, so it cannot ask for you. The pharmacies' own pages are linked below.";
  }
  if (!engine) return "The assistant is still loading. Try again in a moment.";
  if (needsKey()) {
    document.querySelector("#agent-app .ns-settings").open = true;
    $("ns-key").focus();
    return "The assistant needs your AI provider key first. Saving it reloads this page and empties your list, because nothing here is saved. Then pick again.";
  }
  if (document.querySelector(".ns-inputbar").dataset.turnActive === "true") return "The assistant is still working on your last message. Try again when it has answered.";
  const input = $("ns-input");
  input.value = text;
  $("ns-send").click();
  input.focus({ preventScroll: true });
  document.querySelector(".ns-chat").scrollIntoView({ block: "nearest" });
  return "";
}

/** Follow the runtime's trace: who asks the model, which pharmacy is contacted, when a message ends. */
function follow({ detail: event }, trace) {
  const start = event.phase === "start";
  if (event.kind === "run" && start) search.beginMessage();
  else if (event.kind === "run" && event.phase === "end") {
    // If the model itself wrote a name, the barrier would stop every later message.
    for (const turn of engine.history) turn.content = replaceNames(turn.content, () => "[name removed]");
    const lost = search.endMessage(engine.slyData.reservation, event.status === "error");
    if (lost) warnLostCode(lost);
  } else if (event.kind === "model_call" && start) {
    const agent = trace.spans.get(event.parent);
    log.agent = findPharmacy(agent?.network) ? `${findPharmacy(agent.network).name}'s agent` : `Sottovoce's ${agent?.agent.replace("sottovoce_", "").replaceAll("_", " ") ?? "agent"}`;
  } else if (event.kind === "remote_fetch" && start) {
    const shop = PHARMACIES.find((p) => event.url === `${p.origin}/${p.id}`);
    if (shop) search.noteAsked(shop.id);
  } else if (event.kind === "remote_call" && start && findPharmacy(event.network)) {
    search.noteAsked(event.network, Object.keys(event.requestPayload.sly_data ?? {}));
  }
}

/** Show the consent card, and move focus to its title unless the visitor is busy elsewhere. */
async function consent(info, ask) {
  const answer = ask(info);
  const card = [...document.querySelectorAll("#ns-msgs .ns-consent")].at(-1);
  const title = card?.querySelector(".ns-consent-title");
  const { activeElement: at } = document;
  if (title) {
    card.setAttribute("role", "group");
    card.setAttribute("aria-label", title.textContent);
    if (!at || at === document.body || at.closest("#agent-app")) {
      title.tabIndex = -1; // Enter cannot activate a title, so a stray Enter answers nothing
      title.focus();
    }
  }
  const decision = await answer;
  if (document.activeElement === document.body) $("ns-input")?.focus();
  return decision;
}

async function startAssistant() {
  const base = new URL("./", import.meta.url).href;
  try {
    const { boot } = await import("./runtime/index.js");
    const booted = await boot("#agent-app", { originUrl: base, sandboxWorkerUrl: `${base}runtime/sandbox-worker.js` });
    ({ engine } = booted);
    const ask = engine.onConsent;
    engine.onConsent = (info) => consent(info, ask);
    booted.trace.addEventListener("event", (event) => follow(event, booted.trace));
    $("ns-input").setAttribute("aria-label", "Message to the assistant");
    document.querySelector("#agent-app .ns-settings").open = false; // long, and the status line points to it
    if (needsKey()) $("assistant-status").textContent = "Add your AI provider key in the settings below before you pick: saving it reloads the page and empties your list.";
    else {
      $("assistant-status").textContent = "Connected to this page.";
      const first = document.querySelector("#ns-msgs .ns-msg.bot");
      if (first) first.textContent = GREETING;
    }
  } catch (error) {
    failed = true;
    $("assistant-status").textContent = "The assistant could not load. Your list still works, and the pharmacies' own pages are linked below.";
    console.error("Assistant startup failed", error);
  }
}

startPanel(sendToChat);
startLedger(log);
startGuard($("agent-app"), { list: () => search.list, onStopped: prefill, openPicker });
await startAssistant();
