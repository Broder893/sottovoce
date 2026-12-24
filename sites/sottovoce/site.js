// Starts the page, then the assistant. The page works without the assistant.
import { chatWith, needsKey, startChat } from "./app/chat.js";
import { $ } from "./app/dom.js";
import { follow } from "./app/follow.js";
import { startGuard } from "./app/guard.js";
import { startLedger } from "./app/ledger.js";
import { openPicker, prefill, startPanel } from "./app/panel.js";
import { limitPharmacies } from "./app/pharmacies.js";
import { RequestLog } from "./app/request-log.js";
import { search } from "./app/search.js";

const log = new RequestLog();
window.fetch = log.wrap(limitPharmacies(window.fetch.bind(window))); // before the runtime loads

let engine = null;

async function startAssistant() {
  const base = new URL("./", import.meta.url).href;
  try {
    const { boot } = await import("./runtime/index.js");
    const booted = await boot("#agent-app", { originUrl: base, sandboxWorkerUrl: `${base}runtime/sandbox-worker.js` });
    ({ engine } = booted);
    follow(engine, booted.trace, log);
    startChat();
    const missing = needsKey(engine);
    $("connect").classList.toggle("missing", missing);
    $("connect").open = false; // the runtime opens it, which pushes the list off the screen
    $("connect-title").textContent = missing ? "Connect an AI provider" : "AI model settings";
    $("no-key").hidden = !missing;
    $("assistant-status").textContent = missing ? "Waiting for your AI provider key, above." : "Connected to this page.";
    document.querySelector("#ns-msgs .ns-msg.bot").textContent = "Pick your medicines in the private list and ask me who has them, or where you can collect them all after work. I only see their numbers, so please don't tell me their names. I can also reserve one.";
    $("ns-key").setAttribute("aria-describedby", "key-note");
    $("ns-profile-hint").textContent = ""; // it repeats the title in red before anything went wrong
    document.querySelector(".ns-start-actions").after(document.querySelector(".ns-key-help")); // the field first, then where to get a key
  } catch (error) {
    engine = undefined;
    $("connect").hidden = true;
    $("direct-connect").hidden = true;
    $("assistant-status").textContent = "The assistant could not load. Your list still works: this page can ask the pharmacies itself.";
    console.error("Assistant startup failed", error);
  }
}

startPanel(chatWith(() => engine));
startLedger(log);
startGuard($("agent-app"), { list: () => search.list, onStopped: prefill, openPicker });
await startAssistant();
