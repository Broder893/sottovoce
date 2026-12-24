// The runtime's chat, made part of this page: sending to it, reading it aloud and by keyboard.
import { isAsking } from "./direct.js";
import { $ } from "./dom.js";
import { hideNews } from "./panel.js";
import { search } from "./search.js";

const connect = () => {
  $("key-note").textContent = "Saving a key reloads this page and empties your list, so pick again after that.";
  $("connect").open = true;
  $("connect").scrollIntoView();
  $("ns-key").focus({ preventScroll: true });
};

const SENDING_FOR = 8_000; // at most: a message the runtime refused has no other end
let sending = false; // between a press and the start of the agents' work
const working = () => document.querySelector(".ns-inputbar").dataset.turnActive === "true";

/** Stop a second message pressed while the first is on its way. Runs before the runtime's own handlers. */
function stopSecond(event) {
  if (working() || !$("ns-input").value.trim()) return; // then it guides the agents, or it is empty
  if (sending || isAsking()) {
    event.preventDefault();
    return event.stopImmediatePropagation();
  }
  sending = true;
  setTimeout(() => (sending = false), SENDING_FOR);
}

/** `engine()` is the runtime's engine, null while it loads and undefined when it failed. */
export const chatWith = (engine) => ({
  /** The assistant cannot be asked in this visit: it has no key, or it did not load. */
  keyless: () => engine() === undefined || (engine() !== null && needsKey(engine())),
  canConnect: () => engine() !== undefined,
  connect,
  /** What must happen before a message can go, or "". Not for a keyless visit. */
  ready() {
    if (engine() === null) return "The assistant is still loading. Try again in a moment.";
    if (isAsking()) return "The pharmacies are still being asked.";
    if (sending || working()) return "The assistant is still working on your last message. Try again when it has answered.";
    return "";
  },
  /** Send a message through the chat box. */
  send(text) {
    $("ns-input").value = text;
    $("ns-send").click();
    $("ns-input").focus({ preventScroll: true });
    document.querySelector(".ns-chat").scrollIntoView({ block: "nearest" });
  },
});

/** The same test as the runtime's "API key required" badge. */
export const needsKey = (engine) => !engine.mockLLM && !engine.publisherFundedLLM && (!engine.byokKey || engine.byokKey === "demo");

/** A card asks the visitor something: name it, and move the focus there unless they are busy elsewhere. */
function onCard(card) {
  const title = card.querySelector(".ns-consent-title");
  if (card.classList.contains("ns-action-window")) {
    // Only a reservation needs a window. Elsewhere the runtime offers one because the pharmacy's
    // hidden frame did not load, and waiting for the visitor would hold up the other answers.
    // It stops waiting after 2 minutes, but the card's button would still open a window.
    const cancel = () => card.querySelector('[data-d="cancel"]')?.click();
    if (!search.reserving) return cancel();
    setTimeout(cancel, 110_000);
  }
  card.setAttribute("role", "group");
  card.setAttribute("aria-label", title.textContent);
  const { activeElement: at } = document;
  if (at && at !== document.body && !at.closest("#assistant")) return;
  title.tabIndex = -1; // Enter cannot activate a title, so a stray Enter answers nothing
  title.focus();
}

export function startChat() {
  const app = $("agent-app");
  app.addEventListener("click", (event) => event.target.closest("#ns-send") && stopSecond(event), true);
  app.addEventListener("keydown", (event) => event.key === "Enter" && !event.isComposing && event.target.id === "ns-input" && stopSecond(event), true);
  new MutationObserver(() => (sending = false)).observe(document.querySelector(".ns-inputbar"), { attributeFilter: ["data-turn-active"] });
  const messages = $("ns-msgs");
  for (const [name, value] of Object.entries({ role: "log", "aria-live": "polite", "aria-label": "Conversation", tabindex: "0" })) messages.setAttribute(name, value);
  $("ns-input").setAttribute("aria-label", "Message to the assistant");
  $("ns-input").addEventListener("input", hideNews);
  document.querySelector(".ns-inputbar").before($("news"));
  new MutationObserver((changes) => {
    for (const node of changes.flatMap((change) => [...change.addedNodes])) {
      if (!node.isConnected || !node.classList) continue;
      if (node.classList.contains("ns-consent")) onCard(node);
      // The private side shows the code, and this side is the one the AI can read.
      else if (node.classList.contains("ns-private-note")) node.hidden = search.reservations.some(({ text }) => node.textContent.includes(text));
      // The pressed button is gone with its card's choices.
      else if (node.classList.contains("ns-consent-done") && document.activeElement === document.body) $("ns-input").focus();
    }
  }).observe(messages, { childList: true, subtree: true });
}
