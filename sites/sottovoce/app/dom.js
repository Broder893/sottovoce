import { TIME_ZONE } from "./pharmacies.js";

export const $ = (id) => document.getElementById(id);

/** Make an element. `props` are DOM properties, or attributes when the name has a "-" or is role. */
export function el(tag, props = {}, ...children) {
  const node = document.createElement(tag);
  for (const [key, value] of Object.entries(props)) {
    if (key === "role" || key.includes("-")) node.setAttribute(key, value);
    else node[key] = value;
  }
  node.append(...children);
  return node;
}

const drawn = new WeakMap();
/**
 * Draw `node` again when `state` differs from last time. The keyboard focus stays on the
 * control with the same data-key.
 */
export function redraw(node, state, draw) {
  const now = JSON.stringify(state);
  if (drawn.get(node) === now) return;
  drawn.set(node, now);
  const key = node.contains(document.activeElement) && document.activeElement.dataset.key;
  node.replaceChildren(...draw());
  if (key) node.querySelector(`[data-key="${key}"]`)?.focus();
}

const atShop = (options) => {
  const { format } = new Intl.DateTimeFormat("en-GB", { hour: "2-digit", minute: "2-digit", timeZone: TIME_ZONE, ...options });
  return (at) => format(at).replace("GMT+0", "GMT"); // Chromium says "GMT+0", Node says "GMT"
};
/** Times are the pharmacies', as on their tickets. */
export const shortTime = atShop();
export const exactTime = atShop({ second: "2-digit", timeZoneName: "short" });
