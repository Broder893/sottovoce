// The window where a visitor reserves: the only place where this pharmacy shows the medicine's
// name. The bridge opens it on this origin when Sottovoce's assistant asks. What goes back to
// that assistant is when to collect it. The code goes back as sly_data, which no model reads.
import { collection, openState, shortTime } from "../hours.js";
import { SHOP } from "../shop.js";
import { post } from "./api.js";

const READ_MS = 60_000; // how long the code stays up before the visitor is back in the chat
const OPEN_MS = 160_000; // the runtime closes this window and drops its answer after 180 s

export const reserveAction = () => ({
  name: "reserve_sealed_item",
  description: "Reserve the sealed item that came with this request. This pharmacy's own window opens, where the visitor sees what it is and confirms or cancels, so ask nothing first and do not ask them to confirm. Takes no input. Returns once they have decided: with ok true it is on hold, and collectBy says until when; with ok false nothing is reserved and the reason says why. The code is shown privately to the visitor.",
  effect: "irreversible",
  availability: "bridge",
  callerOrigins: SHOP.callers,
  confirmsInWindow: true,
  slyData: { reads: ["sealed_reservation"], writes: ["reservation"] },
  inputSchema: { type: "object", properties: {}, additionalProperties: false },
  execute: reserve,
});

async function reserve(args, { slyData, callerOrigin }) {
  const sealed = slyData?.sealed_reservation;
  if (!sealed?.letter) return { ok: false, reason: "No sealed reservation came with this request." };
  if (sealed.shop !== SHOP.shop) return { ok: false, reason: "This reservation is sealed for another pharmacy." };
  return new ReserveWindow(sealed.letter, callerOrigin).result;
}

function el(tag, props, ...children) {
  const node = Object.assign(document.createElement(tag), props);
  node.append(...children);
  return node;
}
const detail = (text) => el("span", { className: "rw-detail", textContent: text });
const facts = (rows) =>
  el("dl", { className: "rw-facts" }, ...rows.map(([term, ...value]) => el("div", {}, el("dt", { textContent: term }), el("dd", {}, ...value))));

class ReserveWindow {
  constructor(letter, callerOrigin) {
    this.letter = letter;
    this.caller = new URL(callerOrigin).host;
    this.busy = false;
    this.unsure = false; // true from Confirm until the server answers
    this.result = new Promise((resolve, reject) => Object.assign(this, { resolve, reject }));
    window.addEventListener("pagehide", () => this.leave());
    this.endsAt = Date.now() + OPEN_MS;
    setTimeout(() => this.leave(), OPEN_MS);
    this.frame();
    this.check();
  }

  /** End the action with what is known now. Also runs when the visitor just closes the window, or at its time limit. */
  leave() {
    if (this.held) this.resolve(this.held);
    else if (this.unsure) this.reject(new Error(`The pharmacy's server did not answer after the visitor confirmed, so the item may be on hold. Reserving it again gives the same code, not a second pack. Or phone ${SHOP.phone}.`));
    else this.resolve({ ok: false, reason: this.refusal ?? "The visitor did not confirm. Nothing was reserved." });
  }

  frame() {
    const here = (path) => new URL(path, import.meta.url).href;
    document.title = `Reserve at ${SHOP.name}`;
    document.head.append(
      el("meta", { name: "viewport", content: "width=device-width, initial-scale=1" }),
      el("link", { rel: "icon", href: here("../favicon.svg") }),
      el("link", { rel: "stylesheet", href: here("../styles.css") }),
      el("link", { rel: "stylesheet", href: here("./reserve-window.css") }),
    );
    document.body.className = "reserve-window";
    this.main = el("main", { className: "rw-main" });
    document.body.append(
      el("header", { className: "rw-head" }, el("img", { src: here("../favicon.svg"), alt: "" }), el("p", { textContent: SHOP.name })),
      this.main,
      el("footer", { className: "rw-foot", textContent: "Demo: this pharmacy, its stock and this reservation are invented. Do not come to collect anything." }),
    );
  }

  /** Show one screen, and start screen readers and the keyboard at its heading. */
  show(title, ...content) {
    const heading = el("h1", { textContent: title, tabIndex: -1 });
    this.main.replaceChildren(heading, ...content);
    this.main.setAttribute("aria-busy", String(this.busy));
    heading.focus();
  }

  button(text, action, className = "rw-button") {
    const button = el("button", { type: "button", textContent: text, className });
    button.addEventListener("click", () => this.busy || action());
    return button;
  }

  /** Open the letter on the server, and show what is in it. */
  async check() {
    this.busy = true;
    this.show("Opening your sealed request", el("p", { textContent: "One moment. We are looking at our shelves." }));
    let item;
    try {
      item = await post("/api/open", this.letter);
    } catch {
      item = { ok: false, reason: "Our server did not answer. Try again in a moment." };
    }
    this.busy = false;
    if (item.code) this.done(item);
    else if (item.ok) this.ask(item);
    else this.refuse(item.reason);
  }

  ask({ name, form, when, heldUntil }) {
    const now = Date.now();
    this.when = when;
    this.problem = el("p", { className: "rw-problem", hidden: true });
    this.problem.setAttribute("role", "alert");
    this.confirmButton = this.button("Confirm reservation", () => this.confirm());
    this.cancelButton = this.button("Cancel", () => this.leave(), "rw-button rw-quiet");
    this.show(
      "Reserve this item?",
      el("p", { className: "rw-asked" }, "Sottovoce, at ", el("strong", { textContent: this.caller }), ", sent us this sealed. Only we could open it."),
      el("section", { className: "rw-label", ariaLabel: "What you are reserving" },
        el("p", { className: "rw-medicine", textContent: name }),
        el("p", { className: "rw-form", textContent: form }),
        facts([
          ["Collect by", el("strong", { textContent: shortTime(Date.parse(heldUntil), SHOP) }), detail("2 hours of opening time. Closed hours do not count.")],
          when === "now"
            ? ["One pack", "In stock now"]
            : ["One pack", `Ordered for tomorrow. Ready from ${shortTime(collection(when, now, SHOP).from, SHOP)}`],
          ["Where", SHOP.address, detail(openState(now, SHOP).text)],
        ])),
      el("ul", { className: "rw-next" },
        el("li", { textContent: "Bring your prescription. The pharmacist checks it at the counter." }),
        el("li", { textContent: "Your Sottovoce page gets a code. The AI gets only the time." }),
        el("li", { textContent: "You have two and a half minutes. After that, nothing is reserved." })),
      this.problem,
      el("div", { className: "rw-buttons" }, this.confirmButton, this.cancelButton),
    );
  }

  setBusy(busy) {
    this.busy = busy;
    this.main.setAttribute("aria-busy", String(busy));
    this.confirmButton.textContent = busy ? "Reserving…" : "Confirm reservation";
    // aria-disabled, not disabled: a disabled button would drop the keyboard focus.
    for (const button of [this.confirmButton, this.cancelButton]) button.setAttribute("aria-disabled", String(busy));
  }

  async confirm() {
    this.problem.hidden = true;
    this.unsure = true;
    this.setBusy(true);
    let hold;
    try {
      hold = await post("/api/reserve", { letter: this.letter, when: this.when });
    } catch {
      // It may be on hold already. The same letter always gets the same hold, so asking again is safe.
      this.setBusy(false);
      this.problem.textContent = "Our server did not answer, so we cannot tell if it is reserved. Confirm again: you will not get two.";
      this.problem.hidden = false;
      return;
    }
    this.unsure = false;
    this.setBusy(false);
    if (hold.ok) this.done(hold);
    else this.refuse(hold.reason);
  }

  refuse(reason) {
    this.refusal = reason;
    this.show("Nothing is reserved",
      el("p", { className: "rw-problem", textContent: reason }),
      el("p", {}, "You can also phone us on ", el("a", { href: `tel:${SHOP.phone}`, textContent: SHOP.phone }), "."),
      el("div", { className: "rw-buttons" },
        this.button("Check again", () => this.check()),
        this.button("Back to the chat", () => this.leave(), "rw-button rw-quiet")));
  }

  done({ code, heldUntil }) {
    const collectBy = shortTime(Date.parse(heldUntil), SHOP);
    this.held = {
      ok: true,
      pharmacy: SHOP.name,
      collectBy,
      note: "The code is shown privately to the visitor.",
      sly_data: { reservation: `${code} · ${SHOP.name} · collect by ${collectBy}` },
    };
    const left = Math.min(READ_MS, this.endsAt - Date.now());
    const closes = left === READ_MS ? "in one minute" : `in ${Math.max(1, Math.round(left / 1000))} seconds`;
    this.show("Reserved",
      el("section", { className: "rw-label", ariaLabel: "Your reservation" },
        el("p", { className: "rw-small", textContent: "Say this code at the counter" }),
        el("p", { className: "rw-code", textContent: code }),
        facts([["Collect by", collectBy], ["Where", SHOP.address]])),
      el("p", { textContent: `Your Sottovoce page keeps this code too, where the AI cannot read it. This window closes ${closes}.` }),
      el("div", { className: "rw-buttons" }, this.button("Back to the chat", () => this.leave())));
    setTimeout(() => this.leave(), READ_MS);
  }
}
