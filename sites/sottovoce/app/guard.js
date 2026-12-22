// Stops a message that names a catalogue medicine before the chat takes it. The listeners run
// in the capture phase, so the runtime's own handlers never see the message.
import { $ } from "./dom.js";
import { findNames, replaceNames } from "./names.js";

/**
 * What to do with a message: null lets it go. Otherwise {name, rewrite}: the first medicine it
 * names, and the message with item numbers in their place when every one is on the list.
 */
export function checkMessage(text, list) {
  const names = findNames(text).map((hit) => hit.name);
  if (names.length === 0) return null;
  const numberOf = (name) => {
    const items = list.filter((m) => m.name === name);
    return items.length === 1 ? items[0].item : 0; // two strengths of one medicine: the visitor must say which
  };
  const missing = names.find((name) => !numberOf(name));
  return { name: missing ?? names[0], rewrite: missing ? "" : replaceNames(text, (name) => `item ${numberOf(name)}`) };
}

/** `onStopped(name)` gets the medicine the visitor still has to pick. */
export function startGuard(root, { list, onStopped, openPicker }) {
  const show = (text, offer) => {
    $("guard-text").textContent = text;
    $("guard-open").hidden = !offer;
    $("guard").hidden = false;
    $("guard").scrollIntoView({ block: "nearest" });
  };
  const stop = (event, fields) => {
    $("guard").hidden = true;
    for (const field of fields) {
      const found = checkMessage(field.value, list());
      if (!found) continue;
      event.preventDefault();
      event.stopImmediatePropagation();
      field.value = found.rewrite;
      if (found.rewrite) return show("Not sent: that named a medicine. It is on your list, so the message now uses its number. Check it and send it again.", false);
      onStopped(found.name);
      return show("Not sent: that named a medicine, or something spelled like one. Pick it in your private list instead, then ask about its number.", true);
    }
  };
  const message = () => [root.querySelector("#ns-input")].filter(Boolean);
  root.addEventListener("click", (event) => event.target.closest("#ns-send") && stop(event, message()), true);
  root.addEventListener("keydown", (event) => event.key === "Enter" && !event.isComposing && event.target.id === "ns-input" && stop(event, message()), true);
  root.addEventListener("submit", (event) => stop(event, event.target.querySelectorAll("input:not([type=checkbox], [type=radio]), textarea")), true);
  $("guard-open").addEventListener("click", () => {
    $("guard").hidden = true;
    openPicker();
  });
}
