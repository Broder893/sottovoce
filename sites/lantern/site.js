// Starts the counter assistant in the page's #assistant section. The page needs #agent-app and
// #assistant-status, and works the same when this fails.
const SLOTS = ["header", "chat", "agents", "settings"];
const GREETING = "Hello. Ask me about opening hours, services, our address or phone number. Please leave medicine names out of this chat.";
const NO_KEY = "I can tell you our hours, services, address and phone number once you add an AI provider key under AI model settings.";

const status = document.querySelector("#assistant-status");
const root = document.querySelector("#agent-app");
const base = new URL("./", import.meta.url).href;
try {
  const { boot } = await import("./runtime/index.js");
  root.append(...SLOTS.map((name) => {
    const slot = document.createElement("div");
    slot.dataset.nsSlot = name;
    return slot;
  }));
  const { engine } = await boot(root, { originUrl: base, sandboxWorkerUrl: `${base}runtime/sandbox-worker.js` });
  const needsKey = !engine.mockLLM && !engine.publisherFundedLLM && (!engine.byokKey || engine.byokKey === "demo");
  status.textContent = needsKey ? "To chat, add a key for your AI provider under AI model settings." : "Ready. Ask about hours, services, address or phone.";
  const first = root.querySelector(".ns-msg.bot");
  if (first) first.textContent = needsKey ? NO_KEY : GREETING;
  // The runtime opens its settings when there is no key. They are long, and the first message points to them.
  const settings = root.querySelector(".ns-settings");
  if (settings) settings.open = false;
  root.querySelector(".ns-settings-body")?.append(root.querySelector("#ns-devtoggle"));
  root.querySelector("#ns-input")?.setAttribute("aria-label", "Your question, without medicine names");
  const messages = root.querySelector("#ns-msgs");
  for (const [name, value] of Object.entries({ role: "log", "aria-live": "polite", "aria-label": "Conversation", tabindex: "0" })) messages.setAttribute(name, value);
} catch (error) {
  root.replaceChildren();
  status.textContent = "The assistant could not load. Everything else on this page still works.";
  console.error(error);
}
