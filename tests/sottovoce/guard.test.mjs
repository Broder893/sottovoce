// The chat check and the stop on a second press, on a page with just enough parts for them.
import assert from "node:assert/strict";
import test from "node:test";

const parts = {};
class Part {
  constructor(id = "") { Object.assign(this, { id, value: "", hidden: false, dataset: {}, heard: [], textContent: "" }); }
  addEventListener(type, run, capture) { this.heard.push({ type, run, capture }); }
  closest(selector) { return selector === `#${this.id}` ? this : null; }
  querySelector(selector) { return parts[selector.replace(/^[#.]/, "")] ?? null; }
  querySelectorAll() { return []; }
  setAttribute() {}
  scrollIntoView() {}
  before() {}
  focus() {}
}
for (const id of ["agent-app", "ns-input", "ns-send", "ns-msgs", "ns-inputbar", "guard", "guard-text", "guard-open", "news"]) parts[id] = new Part(id);
globalThis.document = { getElementById: (id) => (parts[id] ??= new Part(id)), querySelector: (selector) => parts[selector.slice(1)] };
let turnChanged;
globalThis.MutationObserver = class {
  constructor(run) { this.run = run; }
  observe(node) { if (node === parts["ns-inputbar"]) turnChanged = this.run; }
};
const { startGuard } = await import("../../sites/sottovoce/app/guard.js");
const { chatWith, startChat } = await import("../../sites/sottovoce/app/chat.js");

const list = [{ item: 1, name: "Metformin" }];
const stopped = [];
startGuard(parts["agent-app"], { list: () => list, onStopped: (name) => stopped.push(name), openPicker() {} });
startChat();
const engine = { byokKey: "a key" };

/** Fire an event as the browser does in the capture phase. True when the runtime would get it. */
function reaches(type, event) {
  let alive = true;
  const full = { preventDefault() {}, stopImmediatePropagation: () => (alive = false), ...event };
  for (const { run } of parts["agent-app"].heard.filter((h) => h.type === type && h.capture)) if (alive) run(full);
  return alive;
}
const click = () => reaches("click", { target: parts["ns-send"] });
const enter = () => reaches("keydown", { key: "Enter", target: parts["ns-input"] });
const form = (value) => ({ target: { querySelectorAll: () => [{ value }] } });

test("a named medicine is stopped at the button, at Enter and in a form, before the runtime", () => {
  for (const send of [click, enter]) {
    parts["ns-input"].value = "Who has sertraline?";
    assert.equal(send(), false);
    assert.equal(parts["ns-input"].value, "");
    parts["ns-input"].value = "Who has metformin?";
    assert.equal(send(), false);
    assert.equal(parts["ns-input"].value, "Who has item 1?");
  }
  assert.deepEqual(stopped, ["Sertraline", "Sertraline"]);
  assert.deepEqual([reaches("submit", form("metformin")), reaches("submit", form("hello"))], [false, true]);
  assert.equal(chatWith(() => engine).ready(), "", "a stopped message is not on its way");
});

test("a second press is stopped until the agents start, and nothing goes from the page while they work", (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const chat = chatWith(() => engine);
  parts["ns-input"].value = "Who has item 1?";
  assert.deepEqual([click(), click(), enter()], [true, false, false]);
  assert.match(chat.ready(), /still working/);
  parts["ns-inputbar"].dataset.turnActive = "true";
  turnChanged();
  assert.equal(click(), true, "now it guides the agents");
  assert.match(chat.ready(), /still working/);
  parts["ns-inputbar"].dataset.turnActive = "false";
  turnChanged();
  assert.equal(chat.ready(), "");
  assert.equal(click(), true);
  t.mock.timers.tick(8_000); // the runtime refused that one, which it does not say
  assert.equal(chat.ready(), "");
});

test("without a key or an assistant the page says so, but not while it loads", () => {
  assert.deepEqual([null, undefined, { byokKey: "" }, { byokKey: "demo" }, engine].map((e) => chatWith(() => e).keyless()), [false, true, true, true, false]);
  assert.match(chatWith(() => null).ready(), /still loading/);
});
