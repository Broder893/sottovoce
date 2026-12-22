// Keeps every request this page makes to an AI model, exactly as sent: the body, never the
// headers, where the key is. It covers the pharmacies' agents too, since they run in this page.
// Last barrier: a request that contains a catalogue name is not sent at all.
import { countNames } from "./names.js";

const CHAT = /\/chat\/completions\/?$/;
export const STOPPED = "This page stopped the message before it left, because it contained a medicine name. Nothing was sent. Press New chat, pick the medicine in the private panel, and ask about item 1.";

/** All text in a JSON value, so a name split by an escaped line break is still one name. */
function textIn(value) {
  if (typeof value === "string") return value;
  if (value && typeof value === "object") return Object.entries(value).map(([key, inner]) => `${key} ${textIn(inner)}`).join("\n");
  return "";
}

function namesIn(body) {
  let text = "";
  try {
    text = textIn(JSON.parse(body));
  } catch {
    // Not JSON: the raw text below is all there is.
  }
  return Math.max(countNames(text), countNames(body));
}

export class RequestLog extends EventTarget {
  entries = []; // {at, agent, host, names, stopped, body}; a stopped one keeps no body
  /** Who asks next. The runtime announces each model call right before it fetches. */
  agent = "";
  #now;

  constructor({ now = Date.now } = {}) {
    super();
    this.#now = now;
  }

  /** Wrap fetch. Requests that are not chat completions pass through untouched. */
  wrap(send) {
    return async (input, init) => {
      const isRequest = typeof Request !== "undefined" && input instanceof Request;
      const url = isRequest ? input.url : String(input);
      const method = (init?.method ?? (isRequest ? input.method : "GET")).toUpperCase();
      if (method !== "POST" || !CHAT.test(url.split(/[?#]/)[0])) return send(input, init);
      const { agent } = this;
      const body = init?.body ?? (isRequest ? await input.clone().text() : "");
      if (typeof body !== "string") throw new Error("This page could not read a request to the AI model, so it did not send it.");
      const names = namesIn(body);
      const stopped = names > 0;
      this.entries.push({ at: this.#now(), agent, host: URL.canParse(url) ? new URL(url).host : "", names, stopped, ...(stopped ? {} : { body }) });
      this.dispatchEvent(new Event("change"));
      if (stopped) throw new Error(STOPPED);
      return send(input, init);
    };
  }

  get sent() {
    return this.entries.filter((e) => !e.stopped);
  }

  get stopped() {
    return this.entries.length - this.sent.length;
  }

  /** How many times names went out. The barrier keeps this at 0; it is counted, not assumed. */
  get names() {
    return this.sent.reduce((sum, e) => sum + e.names, 0);
  }
}
