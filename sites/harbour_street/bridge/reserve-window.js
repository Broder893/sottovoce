// The window where a visitor reserves: the only place where this pharmacy shows the medicine's
// name. The bridge opens it on this origin when Sottovoce's assistant asks. What goes back to
// that assistant is when to collect it. The code goes back as sly_data, which no model reads.
//
// It says "Nothing is reserved" only after the server read the letter and refused it. When the
// server did not, a pack may be on hold from an earlier try, so the action ends as "unknown".
import { collection, openState, shortTime } from "../hours.js";
import { SHOP } from "../shop.js";
import { post } from "./api.js";

const READ_MS = 60_000; // how long the code stays up, unless the visitor keeps it open
const OPEN_MS = 160_000; // the runtime closes this window and drops its answer after 180 s
const WARN_MS = 30_000; // before the time to decide ends

const AGAIN = "Reserving it again is safe: it gives the same code, not a second pack.";
// Sottovoce's app/follow.js knows this one by its first words: this visit held nothing new.
const NOT_CHECKED = `We could not check this request, so we cannot tell if it is on hold from an earlier try. ${AGAIN}`;
const NO_ANSWER = `The pharmacy's server did not answer after the visitor confirmed, so the item may be on hold. ${AGAIN} Or phone ${SHOP.phone}.`;

export const reserveAction = () => ({
  name: "reserve_sealed_item",
  description: "Reserve the sealed item that came with this request. This pharmacy's own window opens, where the visitor sees what it is and confirms or cancels, so ask nothing first and do not ask them to confirm. Takes no input. Returns once they have decided: with ok true it is on hold, and collectBy says until when; with ok false nothing is reserved and the reason says why. When the outcome is unknown, reserving it again is safe. The code is shown privately to the visitor.",
  effect: "irreversible",
  availability: "bridge",
  callerOrigins: SHOP.callers,
  confirmsInWindow: true,
  slyData: { reads: ["sealed_reservation"], writes: ["reservation", "reservation_ends"] },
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
/** Text that a screen reader says when it changes. */
function liveText(text, role = "status") {
  const node = el("p", { textContent: text });
  node.setAttribute("role", role);
  return node;
}
const detail = (text) => el("span", { className: "rw-detail", textContent: text });
const facts = (rows) =>
  el("dl", { className: "rw-facts" }, ...rows.map(([term, ...value]) => el("div", {}, el("dt", { textContent: term }), el("dd", {}, ...value))));

/** Such as "2.5 minutes" or "40 seconds", rounded down so that the window never closes early. */
function span(ms) {
  const seconds = Math.floor(ms / 1000);
  if (seconds < 60) return `${seconds} seconds`;
  return seconds < 90 ? "1 minute" : `${Math.floor(seconds / 30) / 2} minutes`;
}

class ReserveWindow {
  constructor(letter, callerOrigin) {
    this.letter = letter;
    this.caller = new URL(callerOrigin).host;
    this.busy = false;
    this.answer = null; // what the action returns if the window closes now
    this.unknown = ""; // or why nobody can tell, which comes first
    this.result = new Promise((resolve, reject) => Object.assign(this, { resolve, reject }));
    window.addEventListener("pagehide", () => this.leave());
    this.endsAt = Date.now() + OPEN_MS;
    setTimeout(() => this.leave(), OPEN_MS);
    this.frame();
    this.check();
  }

  /** End the action with what is known now. Also runs when the visitor just closes the window, or at its time limit. */
  leave() {
    if (this.unknown) this.reject(new Error(this.unknown));
    else this.resolve(this.answer);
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
    this.unknown = NOT_CHECKED;
    this.busy = true;
    this.show("Opening your sealed request", el("p", { textContent: "One moment. We are looking at our shelves." }));
    try {
      const item = await post("/api/open", this.letter);
      this.busy = false;
      if (item.code) this.done(item);
      else if (item.ok) this.ask(item);
      else this.refuse(item.reason);
    } catch ({ message }) {
      this.busy = false;
      this.stop("We could not check", message, "If you tried before, we may be holding it. Checking again is safe: you will not get two.");
    }
  }

  ask({ name, form, when, heldUntil }) {
    const now = Date.now();
    this.when = when;
    this.unknown = "";
    this.answer = { ok: false, reason: "The visitor did not confirm. Nothing was reserved." };
    this.problem = Object.assign(liveText("", "alert"), { className: "rw-problem", hidden: true });
    const timeLeft = liveText("");
    setTimeout(() => (timeLeft.textContent = `${span(this.endsAt - Date.now())} left to decide.`), Math.max(0, this.endsAt - now - WARN_MS));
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
        el("li", { textContent: `You have ${span(this.endsAt - now)} to decide. After that this window closes, and nothing is reserved.` })),
      el("div", { className: "rw-buttons" }, this.problem, timeLeft, this.confirmButton, this.cancelButton),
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
    this.unknown = NO_ANSWER;
    this.setBusy(true);
    try {
      const hold = await post("/api/reserve", { letter: this.letter, when: this.when });
      this.busy = false;
      if (hold.ok) this.done(hold);
      else this.refuse(hold.reason);
    } catch ({ message }) {
      // It may be on hold already. The same letter always gets the same hold, so asking again is safe.
      this.setBusy(false);
      this.problem.textContent = `${message} We cannot tell if it is reserved. Confirm again: you will not get two.`;
      this.problem.hidden = false;
    }
  }

  refuse(reason) {
    this.unknown = "";
    this.answer = { ok: false, reason };
    this.stop("Nothing is reserved", reason);
  }

  /** A screen without an item: why, and what to do next. */
  stop(title, problem, ...more) {
    this.show(title,
      el("p", { className: "rw-problem", textContent: problem }),
      ...more.map((text) => el("p", { textContent: text })),
      el("p", {}, "You can also phone us on ", el("a", { href: `tel:${SHOP.phone}`, textContent: SHOP.phone }), "."),
      el("div", { className: "rw-buttons" },
        this.button("Check again", () => this.check()),
        this.button("Back to the chat", () => this.leave(), "rw-button rw-quiet")));
  }

  done({ code, heldUntil }) {
    const collectBy = shortTime(Date.parse(heldUntil), SHOP);
    this.unknown = "";
    this.answer = {
      ok: true,
      pharmacy: SHOP.name,
      collectBy,
      note: "On hold only until collectBy: the visitor must collect it before then. The code is shown privately to the visitor.",
      sly_data: { reservation: `${code} · ${SHOP.name} · collect by ${collectBy}`, reservation_ends: heldUntil },
    };
    const left = this.endsAt - Date.now();
    const timer = setTimeout(() => this.leave(), READ_MS);
    const closes = liveText(`This window closes in ${span(Math.min(READ_MS, left))}.`);
    const back = this.button("Back to the chat", () => this.leave());
    const keep = this.button("Keep it open", () => {
      clearTimeout(timer);
      closes.textContent = `This window now closes in ${span(this.endsAt - Date.now())}, and cannot stay open longer.`;
      keep.remove();
      back.focus();
    }, "rw-button rw-quiet");
    this.show("Reserved",
      el("p", {}, el("strong", { textContent: "Write this code down now." })),
      el("section", { className: "rw-label", ariaLabel: "Your reservation" },
        el("p", { className: "rw-small", textContent: "Say this code at the counter" }),
        el("p", { className: "rw-code", textContent: code }),
        facts([["Collect by", collectBy], ["Where", SHOP.address]])),
      el("p", { textContent: "Your Sottovoce page should show it too, where the AI cannot read it." }),
      closes,
      el("div", { className: "rw-buttons" }, back, ...(left > READ_MS ? [keep] : [])));
  }
}
