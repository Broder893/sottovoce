// What other sites can do here: the real network, bridge actions and reservation window, with this
// pharmacy's server in process and a scripted model. No key and no network. These tests run from
// the repository, because they borrow the server and the official skill's stand-ins from it.
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test, { beforeEach } from "node:test";
import { CATALOGUE } from "../../../kit/catalogue.js";
import { PharmacyServer } from "../../../kit/pharmacy-server.js";
import { openAnswer, sealLetter, sealSearch } from "../../../kit/sealed-search.js";
import { ScriptedModel } from "../../../.claude/skills/agentify-website/templates/tests/scripted_model.mjs";
import { StubDocument } from "../../../.claude/skills/agentify-website/templates/tests/stub_document.mjs";
import { StubElement } from "../../../.claude/skills/agentify-website/templates/tests/stub_element.mjs";
import { registerActions as registerBridgeActions } from "../bridge/bridge-actions.js";
import { ActionRegistry } from "../runtime/actions.js";
import { AgentNetwork, validateNetwork } from "../runtime/kernel.js";
import { runAgent } from "../runtime/runner.js";
import { TraceBus } from "../runtime/trace.js";
import { SHOP } from "../shop.js";
import { registerActions as registerPageActions } from "../site-actions.js";

const { shop } = SHOP;
const ORIGIN = "https://pharmacy.example";
const CALLER = SHOP.callers[0];
const COUNTER = `${shop}_counter`;
const ANSWER = `sealed_answer_${shop}`;
const NOW = CATALOGUE.find((m) => m.id === "sertraline-50"); // one pack
const TOMORROW = CATALOGUE.find((m) => m.id === "clozapine-100");
const ABSENT = CATALOGUE.find((m) => m.id === "lithium-carbonate-400");
const STOCK = [{ id: NOW.id, now: 1, tomorrow: false }, { id: TOMORROW.id, now: 0, tomorrow: true }];

const readJson = async (path) => JSON.parse(await readFile(new URL(path, import.meta.url), "utf8"));
const config = await readJson(`../${shop}.network.json`);
const manifest = await readJson("../agent-manifest.json");
const network = new AgentNetwork(config, shop);

/** Fail if the text could tell anybody which medicine was meant. */
function assertNoMedicine(value) {
  const text = (typeof value === "string" ? value : JSON.stringify(value)).toLowerCase();
  for (const { id, name, form } of CATALOGUE) {
    for (const word of [id, name, form, ...name.split(/[ /]/)]) {
      if (word !== "carbonate") assert.ok(!text.includes(word.toLowerCase()), `"${word}" is in: ${text.slice(0, 300)}`);
    }
  }
}

let server;
let requests;
let failNext; // "before" or "after" the server has done its work
beforeEach(() => {
  const map = new Map();
  const storage = { get: async (k) => structuredClone(map.get(k)), put: async (k, v) => void map.set(k, structuredClone(v)) };
  server = new PharmacyServer({ shop, stock: STOCK, storage });
  requests = [];
  failNext = null;
  globalThis.fetch = async (path, init) => {
    requests.push(path);
    const send = () => server.handle(new Request(ORIGIN + path, { ...init, headers: { ...init.headers, Origin: ORIGIN } }), "visitor");
    const fail = failNext;
    failNext = null;
    if (fail === "after") await send();
    if (fail) throw new TypeError("Failed to fetch");
    return send();
  };
  globalThis.window = new EventTarget();
  globalThis.document = new StubDocument();
  document.head = new StubElement("head");
});

function registry(register) {
  const actions = new ActionRegistry();
  const scope = { base: ORIGIN, network: shop };
  // The bridge tells an action who is calling. Here the test does.
  register({ register: (def) => actions.register(scope, { ...def, execute: (args, ctx) => def.execute(args, { ...ctx, callerOrigin: CALLER }) }) });
  return actions;
}

async function call(name, slyData = {}) {
  const actions = registry(registerBridgeActions);
  const { ref } = actions.catalog({ base: ORIGIN, network: shop }).find((a) => a.name === name);
  const plan = actions.prepare({ kind: "action", action: ref, arguments: {} });
  plan[0].slyData = slyData;
  return (await actions.execute(plan, async () => true, "test"))[0];
}

async function sealedFor(item, to = shop) {
  const { publicKey } = await (await server.handle(new Request(`${ORIGIN}/api/key`), "visitor")).json();
  return { sealed_reservation: { shop: to, letter: await sealLetter({ item }, publicKey, to) } };
}

// The reservation window, as a visitor sees and uses it.
const walk = (node) => (typeof node === "string" ? [node] : [node, ...node.children.flatMap(walk)]);
const shown = () => walk(document.body).filter((n) => !n.hidden).map((n) => n.textContent ?? n).join(" ");
const button = (label) => walk(document.body).find((n) => n.tag === "button" && n.textContent === label);
async function see(text) {
  for (let i = 0; i < 500 && !shown().includes(text); i += 1) await new Promise(setImmediate);
  assert.ok(shown().includes(text), `the window does not show "${text}" but: ${shown()}`);
}
const press = async (label) => {
  await see(label);
  button(label).dispatch("click");
};
const stock = async () => (await server.listed()).sort();
const ALL = [`have:${NOW.id}`, `tomorrow:${TOMORROW.id}`];

test("the network, the manifest and the actions agree", () => {
  assert.deepEqual(validateNetwork(network).errors, []);
  assert.equal(network.findFrontMan(), COUNTER);
  const names = (register) => registry(register).catalog({ base: ORIGIN, network: shop }).map((a) => a.name).sort();
  const offered = manifest.actions.agentTools.slice().sort();
  assert.deepEqual(names(registerBridgeActions), offered);
  assert.deepEqual(names(registerPageActions), ["get_pharmacy_info"]);
  const counter = network.getAgentSpec(COUNTER);
  assert.deepEqual(counter.tools.map((t) => t.replace("website_", "")).sort(), offered);
  assert.deepEqual(counter.allow.to_upstream.sly_data, [ANSWER, "reservation"]);
  assertNoMedicine(config);
  assertNoMedicine(manifest);
});

test("only Sottovoce may open the reservation window, and it confirms there", () => {
  const entries = [...registry(registerBridgeActions).entries.values()];
  const reserve = entries.find((e) => e.name === "reserve_sealed_item");
  assert.deepEqual(reserve.callerOrigins, SHOP.callers);
  assert.ok(!reserve.callerOrigins.includes("*"));
  assert.equal(reserve.effect, "irreversible");
  assert.equal(reserve.confirmsInWindow, true);
});

test("a sealed search comes back sealed, and only its owner can open it", async () => {
  const items = [NOW, TOMORROW, ABSENT].flatMap(({ id }) => [`have:${id}`, `tomorrow:${id}`]);
  const { request, state } = await sealSearch(items, shop);
  const receipt = await call("answer_sealed_search", { sealed_searches: { [shop]: request, elsewhere: { v: 1 } } });
  assert.equal(receipt.result.ok, true);
  assertNoMedicine(receipt);
  assert.deepEqual((await openAnswer(receipt.slyData[ANSWER], state)).sort(), ALL);
});

test("a search that is missing, unreadable, over the limit or unanswered is refused in words", async () => {
  assert.match((await call("answer_sealed_search", { sealed_searches: { elsewhere: {} } })).result.reason, /No sealed search/);
  assert.match((await call("answer_sealed_search", { sealed_searches: { [shop]: { v: 9 } } })).result.reason, /not readable/);
  failNext = "before";
  assert.match((await call("answer_sealed_search", { sealed_searches: { [shop]: {} } })).result.reason, /did not answer/);
  for (let i = 0; i < 30; i += 1) await call("answer_sealed_search", { sealed_searches: { [shop]: {} } });
  assert.match((await call("answer_sealed_search", { sealed_searches: { [shop]: {} } })).result.reason, /Too many requests/);
});

test("reserve: the window shows the name, and what returns does not", async (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const sealed = await sealedFor(NOW.id);
  const receipt = call("reserve_sealed_item", sealed);
  await see("Reserve this item?");
  for (const text of [NOW.name, NOW.form, "Today", SHOP.address, new URL(CALLER).host]) await see(text);
  assert.equal(walk(document.body).find((n) => n.tag === "h1").focused, true);
  await press("Confirm reservation");
  await see("Reserved");
  assert.deepEqual(await stock(), [`tomorrow:${TOMORROW.id}`]);
  await press("Back to the chat");
  const { status, result, slyData } = await receipt;
  assert.equal(status, "succeeded");
  assert.deepEqual([result.ok, result.pharmacy, result.when], [true, SHOP.name, "today"]);
  const [code, name, collect, held] = slyData.reservation.split(" · ");
  assert.match(code, /^[A-Z]{1,3}-[A-Z2-9]{6}$/);
  assert.deepEqual([name, collect, held], [SHOP.name, "collect today", `held until ${result.heldUntil}`]);
  assert.match(result.heldUntil, /\d\d:\d\d (GMT|BST)$/);
  assert.ok(shown().includes(code));
  assert.ok(!JSON.stringify(result).includes(code), "the code goes to the visitor, not to the model");
  assertNoMedicine({ result, slyData });
});

test("reserve: an item for tomorrow says so, and the window goes back by itself", async (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const receipt = call("reserve_sealed_item", await sealedFor(TOMORROW.id));
  await see("when our order arrives");
  await press("Confirm reservation");
  await see("Reserved");
  t.mock.timers.tick(10_000);
  const { result, slyData } = await receipt;
  assert.equal(result.when, "tomorrow");
  assert.match(slyData.reservation, /collect tomorrow/);
});

test("reserve: Confirm pressed twice reserves once", async (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const receipt = call("reserve_sealed_item", await sealedFor(NOW.id));
  await see("Confirm reservation");
  const confirm = button("Confirm reservation");
  confirm.dispatch("click");
  confirm.dispatch("click");
  button("Cancel").dispatch("click"); // too late: the answer is on its way
  await see("Reserved");
  window.dispatchEvent(new Event("pagehide"));
  assert.equal((await receipt).result.ok, true);
  assert.equal(requests.filter((path) => path === "/api/reserve").length, 1);
});

test("reserve: Cancel, or closing the window, reserves nothing", async () => {
  for (const leave of [() => press("Cancel"), () => window.dispatchEvent(new Event("pagehide"))]) {
    document.body.children = [];
    const receipt = call("reserve_sealed_item", await sealedFor(NOW.id));
    await see("Cancel");
    await leave();
    assert.deepEqual((await receipt).result, { ok: false, reason: "The visitor did not confirm. Nothing was reserved." });
  }
  assert.deepEqual(await stock(), ALL);
});

test("reserve: a refusal is said in words, and nothing leaks", async () => {
  const receipt = call("reserve_sealed_item", await sealedFor(ABSENT.id));
  await see("Nothing is reserved");
  await see("It is no longer available here.");
  await press("Back to the chat");
  assert.deepEqual((await receipt).result, { ok: false, reason: "It is no longer available here." });
});

test("reserve: the last pack goes while the visitor is deciding", async () => {
  const receipt = call("reserve_sealed_item", await sealedFor(NOW.id));
  await see("Confirm reservation");
  const other = (await sealedFor(NOW.id)).sealed_reservation.letter;
  await fetch("/api/reserve", { method: "POST", body: JSON.stringify({ letter: other, when: "now" }) });
  await press("Confirm reservation");
  await see("Nothing is reserved");
  window.dispatchEvent(new Event("pagehide"));
  const { result } = await receipt;
  assert.equal(result.ok, false);
  assertNoMedicine(result);
});

test("reserve: a letter for another pharmacy, a broken one or none at all", async () => {
  assert.match((await call("reserve_sealed_item", await sealedFor(NOW.id, "elsewhere"))).result.reason, /another pharmacy/);
  assert.match((await call("reserve_sealed_item")).result.reason, /No sealed reservation/);
  assert.deepEqual([requests, document.body.children], [[], []], "no window content and no request");
  // Sealed for another shop, but labelled as ours.
  const { letter } = (await sealedFor(NOW.id, "elsewhere")).sealed_reservation;
  const receipt = call("reserve_sealed_item", { sealed_reservation: { shop, letter } });
  await see("The request is not readable.");
  await press("Back to the chat");
  assert.equal((await receipt).result.ok, false);
});

test("reserve: when the answer is lost, confirming again gives the same hold", async (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const receipt = call("reserve_sealed_item", await sealedFor(NOW.id));
  await see("Confirm reservation");
  failNext = "after";
  await press("Confirm reservation");
  await see("you will not get two");
  await press("Confirm reservation");
  await press("Back to the chat");
  assert.equal((await receipt).result.ok, true);
  assert.equal((await server.holds()).length, 1);
});

test("reserve: when the answer is lost and the window closes, the outcome is unknown", async () => {
  const receipt = call("reserve_sealed_item", await sealedFor(NOW.id));
  await see("Confirm reservation");
  failNext = "after";
  await press("Confirm reservation");
  await see("you will not get two");
  window.dispatchEvent(new Event("pagehide"));
  const { status, error } = await receipt;
  assert.equal(status, "unknown");
  assert.match(error, new RegExp(SHOP.phone));
  assertNoMedicine(error);
});

/** Run the counter agent, on its own page or as called by another site. */
async function counter(text, steps, { called = false, slyData = {} } = {}) {
  const model = new ScriptedModel(steps);
  const ctx = {
    network, manifest, slyData, isTop: !called, frontMan: COUNTER, history: [], llm: model, trace: new TraceBus(),
    actions: registry(called ? registerBridgeActions : registerPageActions), baseOrigin: ORIGIN, displayOrigin: "pharmacy.example",
  };
  const answer = await runAgent(ctx, COUNTER, text, null, []);
  for (const { messages, tools } of model.calls) assertNoMedicine({ messages, tools });
  return { answer, model, slyData: ctx.slyData };
}

test("counter: on its own page it reads the facts and can neither search nor reserve", async () => {
  const { model } = await counter("Are you open now?", [{ tool: "website_get_pharmacy_info" }, { text: "Yes." }]);
  assert.ok(model.toolNames(0).includes("website_get_pharmacy_info"));
  assert.ok(!model.toolNames(0).some((name) => /sealed/.test(name)));
  const result = JSON.stringify(model.toolResults(1));
  assert.ok(result.includes(SHOP.phone) && result.includes(SHOP.address));
});

test("counter: called by another site, it answers a sealed search it cannot read", async () => {
  const { request, state } = await sealSearch([`have:${NOW.id}`, `tomorrow:${NOW.id}`], shop);
  const { model, slyData } = await counter(
    "Please answer the sealed search that came with this request.",
    [{ tool: "website_answer_sealed_search" }, { text: "The sealed answer is on its way." }],
    { called: true, slyData: { sealed_searches: { [shop]: request } } },
  );
  assert.match(JSON.stringify(model.toolResults(1)), /on its way/);
  assert.ok(!JSON.stringify(model.calls).includes(request.points[0]), "no model sees the sealed search");
  assert.deepEqual(await openAnswer(slyData[ANSWER], state), [`have:${NOW.id}`]);
});

test("counter: called to reserve, the model gets the day and the time, not the name or the code", async (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const run = counter(
    "Please reserve the sealed item that came with this request.",
    [{ tool: "website_reserve_sealed_item" }, { text: "Item 1 is on hold for today." }],
    { called: true, slyData: await sealedFor(NOW.id) },
  );
  await press("Confirm reservation");
  await see("Say this code at the counter");
  await press("Back to the chat");
  const { model, slyData } = await run;
  const [code] = slyData.reservation.split(" · ");
  assert.match(JSON.stringify(model.toolResults(1)), /today/);
  assert.ok(!JSON.stringify(model.calls).includes(code));
});
