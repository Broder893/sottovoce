// The runtime's chat, made part of this page: sending to it, reading it aloud and by keyboard.
import { $ } from "./dom.js";
import { hideNews } from "./panel.js";
import { search } from "./search.js";

const connect = (text) => {
  $("key-note").textContent = text;
  $("connect").open = true;
  $("connect").scrollIntoView();
  $("ns-key").focus({ preventScroll: true });
};

/** `engine()` is the runtime's engine, null while it loads and undefined when it failed. */
export const chatWith = (engine) => ({
  /** What must happen before a message can go, or "". */
  ready() {
    if (engine() === undefined) return "The assistant could not load, so it cannot ask for you. The pharmacies' own pages are linked below.";
    if (engine() === null) return "The assistant is still loading. Try again in a moment.";
    if (needsKey(engine())) {
      connect("Nobody was asked yet: the assistant needs your key first. Saving it reloads this page and empties your list, so pick again after that.");
      return "Connect an AI provider first, above.";
    }
    if (document.querySelector(".ns-inputbar").dataset.turnActive === "true") return "The assistant is still working on your last message. Try again when it has answered.";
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
