// What other sites can do at one pharmacy: the real network, bridge actions and reservation window,
// with its server in process and a scripted model. No key and no network. scripts/test.mjs runs
// these for each pharmacy, named in PHARMACY.
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test, { afterEach, beforeEach, mock } from "node:test";
import { CATALOGUE } from "../../kit/catalogue.js";
import { PharmacyServer } from "../../kit/pharmacy-server.js";
import { openAnswer, sealLetter, sealSearch } from "../../kit/sealed-search.js";
import { ScriptedModel } from "../../.claude/skills/agentify-website/templates/tests/scripted_model.mjs";
import { StubDocument } from "../../.claude/skills/agentify-website/templates/tests/stub_document.mjs";
import { StubElement } from "../../.claude/skills/agentify-website/templates/tests/stub_element.mjs";

const site = new URL(`../../sites/${process.env.PHARMACY ?? "old_mill"}/`, import.meta.url);
const load = (path) => import(new URL(path, site));
const { SHOP } = await load("shop.js");
const { collection, openState, shortTime, visitTimes } = await load("hours.js");
const { registerActions: registerBridgeActions } = await load("bridge/bridge-actions.js");
const { registerActions: registerPageActions } = await load("site-actions.js");
const { ActionRegistry } = await load("runtime/actions.js");
const { AgentNetwork, validateNetwork } = await load("runtime/kernel.js");
const { runAgent } = await load("runtime/runner.js");
const { TraceBus } = await load("runtime/trace.js");

const { shop } = SHOP;
const ORIGIN = "https://pharmacy.example";
const CALLER = SHOP.callers[0];
const COUNTER = `${shop}_counter`;
const ANSWER = `sealed_answer_${shop}`;
const NOW = CATALOGUE.find((m) => m.id === "sertraline-50"); // one pack
const TOMORROW = CATALOGUE.find((m) => m.id === "clozapine-100");
const ABSENT = CATALOGUE.find((m) => m.id === "lithium-carbonate-400");
const STOCK = [{ id: NOW.id, now: 1, tomorrow: false }, { id: TOMORROW.id, now: 0, tomorrow: true }];

const readJson = async (path) => JSON.parse(await readFile(new URL(path, site), "utf8"));
const config = await readJson(`${shop}.network.json`);
const manifest = await readJson("agent-manifest.json");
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
let failNext; // "before" or "after" the server has done its work, or "silent"
beforeEach(() => {
  mock.timers.enable({ apis: ["setTimeout", "Date"], now: Date.parse("2027-01-11T10:00Z") }); // a Monday
  const map = new Map();
  const storage = { get: async (k) => structuredClone(map.get(k)), put: async (k, v) => void map.set(k, structuredClone(v)) };
  server = new PharmacyServer({ shop: SHOP, stock: STOCK, storage, now: () => Date.now() });
  requests = [];
  failNext = null;
  globalThis.fetch = async (path, init) => {
    requests.push(path);
    const send = () => server.handle(new Request(ORIGIN + path, { ...init, headers: { ...init.headers, Origin: ORIGIN } }), "visitor");
    const fail = failNext;
    failNext = null;
    if (fail === "after") await send();
    if (fail === "silent") await new Promise((resolve) => init.signal.addEventListener("abort", resolve));
    if (fail) throw new TypeError("Failed to fetch");
    return send();
  };
  globalThis.window = new EventTarget();
  globalThis.document = new StubDocument();
  document.head = new StubElement("head");
});
afterEach(() => mock.timers.reset());
const SECOND = 1000;
const collectBy = (when) => shortTime(collection(when, Date.now(), SHOP).until, SHOP);
/** Make the next request get no answer, and its 12 seconds pass at once. */
function silence(t) {
  failNext = "silent";
  t.mock.method(AbortSignal, "timeout", (ms) => {
    assert.equal(ms, 12_000);
    const control = new AbortController();
    setImmediate(() => control.abort());
    return control.signal;
  }, { times: 1 });
}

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
  const { publicKey } = await server.keys();
  return { sealed_reservation: { shop: to, letter: await sealLetter({ item }, publicKey, to) } };
}

// The reservation window, as a visitor sees and uses it.
const walk = (node) => (typeof node === "string" ? [node] : [node, ...node.children.flatMap(walk)]);
const shown = () => walk(document.body).filter((n) => !n.hidden).map((n) => n.textContent ?? n).join(" ");
const button = (label) => walk(document.body).find((n) => n.tag === "button" && n.textContent === label);
async function see(text) {
  const limit = performance.now() + 5000;
  while (!shown().includes(text) && performance.now() < limit) await new Promise(setImmediate);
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
  assert.deepEqual(counter.allow.to_upstream.sly_data, [ANSWER, "reservation", "reservation_ends"]);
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
  const answer = receipt.slyData[ANSWER];
  assert.deepEqual((await openAnswer(answer, state)).sort(), ALL);
  assert.equal(answer.publicKey, (await server.keys()).publicKey);
  assert.equal(answer.hours, openState(Date.now(), SHOP).text);
  assert.match(answer.hours, /^(Open until|Closed, opens) .*\d\d:\d\d GMT$/);
  assert.ok(answer.hours.length <= 80);
  assert.deepEqual(answer.times, visitTimes(Date.now(), SHOP));
  assert.deepEqual(Object.keys(receipt.result), ["ok", "note"], "the model reads no times");
});

test("a search that is missing, unreadable, over the limit or unanswered is refused in words", async (t) => {
  assert.match((await call("answer_sealed_search", { sealed_searches: { elsewhere: {} } })).result.reason, /No sealed search/);
  assert.match((await call("answer_sealed_search", { sealed_searches: { [shop]: { v: 9 } } })).result.reason, /not readable/);
  failNext = "before";
  assert.match((await call("answer_sealed_search", { sealed_searches: { [shop]: {} } })).result.reason, /did not answer/);
  silence(t);
  assert.match((await call("answer_sealed_search", { sealed_searches: { [shop]: {} } })).result.reason, /did not answer/);
  for (let i = 0; i < 12; i += 1) await call("answer_sealed_search", { sealed_searches: { [shop]: {} } });
  assert.match((await call("answer_sealed_search", { sealed_searches: { [shop]: {} } })).result.reason, /Too many requests/);
});

test("reserve: the window shows the name, and what returns does not", async () => {
  const sealed = await sealedFor(NOW.id);
  const receipt = call("reserve_sealed_item", sealed);
  await see("Reserve this item?");
  const by = collectBy("now");
  for (const text of [NOW.name, NOW.form, by, "In stock now", SHOP.address, new URL(CALLER).host]) await see(text);
  assert.equal(walk(document.body).find((n) => n.tag === "h1").focused, true);
  await press("Confirm reservation");
  await see("Reserved");
  assert.deepEqual(await stock(), [`tomorrow:${TOMORROW.id}`]);
  await press("Back to the chat");
  const { status, result, slyData } = await receipt;
  assert.equal(status, "succeeded");
  assert.deepEqual(result, { ok: true, pharmacy: SHOP.name, collectBy: by, note: "On hold only until collectBy: the visitor must collect it before then. The code is shown privately to the visitor." });
  const [code, name, collect] = slyData.reservation.split(" · ");
  assert.match(code, /^[A-Z]{1,3}-[A-Z2-9]{6}$/);
  assert.deepEqual([name, collect], [SHOP.name, `collect by ${by}`]);
  assert.match(by, /^Mon 11 Jan, \d\d:\d\d GMT$/);
  assert.ok(slyData.reservation.length <= 120);
  assert.ok(shown().includes(code));
  assert.ok(!JSON.stringify(result).includes(code), "the code goes to the visitor, not to the model");
  assertNoMedicine({ result, slyData });
});

test("reserve: an item for tomorrow says so, and the window goes back after a minute", async () => {
  const receipt = call("reserve_sealed_item", await sealedFor(TOMORROW.id));
  for (const text of ["Ordered for tomorrow", "Ready from Tue 12 Jan", collectBy("tomorrow")]) await see(text);
  await press("Confirm reservation");
  await see("Write this code down now.");
  await see("This window closes in 1 minute.");
  mock.timers.tick(60 * SECOND - 1);
  assert.equal(await Promise.race([receipt, new Promise((r) => setImmediate(r, "waiting"))]), "waiting");
  mock.timers.tick(1);
  const { result, slyData } = await receipt;
  assert.match(result.collectBy, /^Tue 12 Jan, /);
  assert.ok(slyData.reservation.endsWith(`collect by ${result.collectBy}`));
  assert.equal(slyData.reservation_ends, new Date(Date.parse(slyData.reservation_ends)).toISOString());
  assert.equal(shortTime(Date.parse(slyData.reservation_ends), SHOP), result.collectBy);
});

test("reserve: the window ends before the runtime's 180 seconds, whatever the visitor does", async () => {
  let receipt = call("reserve_sealed_item", await sealedFor(NOW.id));
  await see("You have 2.5 minutes to decide.");
  // The first line, because on a phone the buttons cover the end of the list.
  assert.match(walk(document.body).find((n) => n.tag === "li").textContent, /^You have 2\.5 minutes/);
  mock.timers.tick(130 * SECOND - 1);
  assert.ok(!shown().includes("left to decide"));
  mock.timers.tick(1);
  await see("30 seconds left to decide.");
  await press("Confirm reservation");
  await see("This window closes in 30 seconds");
  assert.equal(button("Keep it open"), undefined, "there is nothing left to add");
  mock.timers.tick(30 * SECOND);
  assert.equal((await receipt).result.ok, true);

  document.body.children = [];
  receipt = call("reserve_sealed_item", await sealedFor(TOMORROW.id));
  await see("Confirm reservation");
  mock.timers.tick(160 * SECOND);
  assert.deepEqual((await receipt).result, { ok: false, reason: "The visitor did not confirm. Nothing was reserved." });
});

test("reserve: the visitor can keep the code open, up to the window's own limit", async () => {
  const receipt = call("reserve_sealed_item", await sealedFor(NOW.id));
  await see("Confirm reservation");
  mock.timers.tick(20 * SECOND);
  await press("Confirm reservation");
  await press("Keep it open");
  await see("This window now closes in 2 minutes");
  assert.equal(button("Keep it open").removed, true);
  assert.equal(button("Back to the chat").focused, true);
  mock.timers.tick(140 * SECOND - 1);
  assert.equal(await Promise.race([receipt, new Promise((r) => setImmediate(r, "waiting"))]), "waiting");
  mock.timers.tick(1);
  assert.equal((await receipt).result.ok, true);
});

test("reserve: the same letter again goes straight to the code it already has", async () => {
  const sealed = await sealedFor(NOW.id); // the only pack
  const first = call("reserve_sealed_item", sealed);
  await press("Confirm reservation");
  await press("Back to the chat");
  const { slyData, result } = await first;
  document.body.children = [];
  mock.timers.tick(600 * SECOND);
  const again = call("reserve_sealed_item", sealed);
  await see("Say this code at the counter");
  assert.equal(button("Confirm reservation"), undefined);
  await press("Back to the chat");
  const second = await again;
  assert.deepEqual([second.slyData, second.result], [slyData, result]);
  assert.equal((await server.holds()).length, 1);
});

test("reserve: Confirm pressed twice reserves once", async () => {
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
  assert.ok(!shown().includes("Nothing is reserved"));
  await press("Back to the chat");
  assert.equal((await receipt).status, "unknown");
});

test("reserve: when the answer is lost, confirming again gives the same hold", async () => {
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

test("reserve: a server that stays silent is not waited for", async (t) => {
  silence(t);
  const receipt = call("reserve_sealed_item", await sealedFor(NOW.id));
  await see("We could not check");
  await see("did not answer");
  await press("Check again");
  await see("Confirm reservation");
  silence(t);
  await press("Confirm reservation");
  await see("you will not get two");
  mock.timers.tick(160 * SECOND);
  assert.equal((await receipt).status, "unknown");
});

/** Use up what one address may ask of a path. */
async function useUp(path) {
  for (let i = 0; i < 30; i += 1) await fetch(path, { method: "POST", body: "{}" });
}

test("reserve: a refusal that did not read the letter never says that nothing is reserved", async () => {
  const sealed = await sealedFor(NOW.id);
  let receipt = call("reserve_sealed_item", sealed);
  await see("Confirm reservation");
  failNext = "after"; // on hold, and the answer is lost
  await press("Confirm reservation");
  await see("you will not get two");
  await useUp("/api/reserve");
  await press("Confirm reservation");
  await see("Too many requests. Try again in 10 minutes. We cannot tell if it is reserved.");
  await press("Cancel");
  assert.equal((await receipt).status, "unknown");
  assert.equal((await server.holds()).length, 1);

  await useUp("/api/open");
  for (const leave of [() => press("Back to the chat"), () => window.dispatchEvent(new Event("pagehide"))]) {
    document.body.children = [];
    receipt = call("reserve_sealed_item", sealed);
    await see("We could not check");
    await see("Too many requests.");
    assert.ok(!shown().includes("Nothing is reserved"));
    await leave();
    const { status, error } = await receipt;
    assert.equal(status, "unknown");
    assert.match(error, /^We could not check/, "Sottovoce reads these words");
    assertNoMedicine(error);
  }
});

test("reserve: closing the window before the server has read the letter leaves it unknown", async () => {
  const receipt = call("reserve_sealed_item", await sealedFor(NOW.id));
  await see("Opening your sealed request");
  window.dispatchEvent(new Event("pagehide"));
  assert.match((await receipt).error, /^We could not check/);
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
  const { times } = slyData[ANSWER];
  for (const value of ["holdMs", times.open[0][0], times.tomorrow.from]) assert.ok(!JSON.stringify(model.calls).includes(value), "or the times");
  assert.deepEqual(await openAnswer(slyData[ANSWER], state), [`have:${NOW.id}`]);
});

test("counter: called to reserve, the model gets the time, not the name or the code", async () => {
  const run = counter(
    "Please reserve the sealed item that came with this request.",
    [{ tool: "website_reserve_sealed_item" }, { text: "Item 1 is on hold." }],
    { called: true, slyData: await sealedFor(NOW.id) },
  );
  await press("Confirm reservation");
  await see("Say this code at the counter");
  await press("Back to the chat");
  const { model, slyData } = await run;
  const [code] = slyData.reservation.split(" · ");
  assert.ok(JSON.stringify(model.toolResults(1)).includes(collectBy("now")));
  assert.ok(!JSON.stringify(model.calls).includes(code));
});
