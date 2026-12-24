// What the page makes of the runtime's trace and of a silent pharmacy, and what it announces.
import assert from "node:assert/strict";
import test from "node:test";
import { TraceBus } from "../../sites/sottovoce/runtime/trace.js";
import { follow } from "../../sites/sottovoce/app/follow.js";
import { resultsText } from "../../sites/sottovoce/app/panel.js";
import { limitPharmacies } from "../../sites/sottovoce/app/pharmacies.js";
import { search } from "../../sites/sottovoce/app/search.js";
import { openPharmacies } from "./helpers.mjs";

const pharmacies = await openPharmacies();
globalThis.document = { getElementById: () => ({}) };
const FOCUS = "methylphenidate-18";
const HOST = "localhost:8082";
const TOOL = { tool: "website_reserve_sealed_item", origin: HOST };

const trace = new TraceBus();
const clock = { calls: [], pause: () => clock.calls.push("pause"), resume: () => clock.calls.push("resume") };
const composition = { clock, deadline: 0 };
const action = { name: "reserve_sealed_item", timeoutMs: 180_000 };
const turns = { streamTurn: (text) => engine.runTurn(text), runTurn: async (text) => text, resolveRemote: async (base) => ({ base, invoke: async () => ({}) }) };
const engine = { ...turns, history: [], slyData: {}, requestConsent: async () => "allow", actions: { entries: new Map([["a", action]]) } };
follow(engine, trace, {});

/** What the runtime's trace shows of a tool's result: its first 240 characters. */
const receipt = (rest) => JSON.stringify({ action: `http://${HOST}::old_mill::reserve_sealed_item`, requestId: `${crypto.randomUUID()}:0`, ...rest }).slice(0, 240);
const unknown = (error) => receipt({ status: "unknown", error });

/** One message that searches, and one that reserves and whose window ends with `result`. */
async function reserve(result) {
  let run = trace.start("run");
  if (search.list.length === 0) search.add(FOCUS);
  const { sly_data: { sealed_searches: searches } } = await search.seal();
  const answer = await pharmacies.answer("old_mill", searches);
  trace.start("remote_call", { peerOrigin: HOST, requestPayload: { sly_data: { sealed_searches: {} } } });
  trace.note("sly_data_accepted", { peerOrigin: HOST, keys: ["sealed_answer_old_mill"] });
  await search.open({ sealed_answer_old_mill: answer });
  trace.end(run);

  run = trace.start("run");
  await engine.requestConsent({ peerOrigin: HOST }, composition);
  assert.equal((await search.reserve({ pharmacy: "old_mill", item: 1 })).ok, true);
  trace.start("remote_call", { peerOrigin: HOST, requestPayload: { sly_data: { sealed_reservation: {} } } });
  const before = search.sent.length;
  if (result) trace.end(trace.start("tool", TOOL), { resultPreview: result });
  trace.fail(run, new Error("no code"));
  return { received: search.sent.length - before, lost: search.lost.length };
}

test("a reservation's end: what the pharmacy got, and whether it may hold a pack", async () => {
  // In this order: a mark, once set, stays until a window has read the letter and holds nothing.
  for (const [name, result, expected] of [
    ["the agent failed before the window", null, { received: 0, lost: 0 }],
    ["the visitor cancelled the card", unknown("Action window cancelled; action not started."), { received: 0, lost: 0 }],
    ["the window never loaded", unknown("Action bridge unavailable. Check framing policy, callerOrigins and login; no action was sent."), { received: 0, lost: 0 }],
    ["the tool could not run", "Error from tool 'website_reserve_sealed_item': Website action is not callable by this agent.", { received: 0, lost: 0 }],
    ["the visitor said no", receipt({ status: "succeeded", result: { ok: false, reason: "The visitor did not confirm." } }), { received: 1, lost: 0 }],
    ["the window could not check", unknown("We could not check this request."), { received: 1, lost: 0 }],
    ["confirmed, and the code did not arrive", receipt({ status: "succeeded", result: { ok: true, pharmacy: "Old Mill Chemist" } }), { received: 1, lost: 1 }],
    ["the next window never loaded", unknown("Action bridge unavailable."), { received: 0, lost: 1 }],
    ["the next window could not check", unknown("We could not check this request."), { received: 1, lost: 1 }],
    ["the next window held nothing", receipt({ status: "succeeded", result: { ok: false, reason: "The visitor did not confirm." } }), { received: 1, lost: 0 }],
    ["the window closed without a word", unknown("Action bridge closed; outcome unknown."), { received: 1, lost: 1 }],
  ]) assert.deepEqual(await reserve(result), expected, name);
});

test("the clock stops from the first window that opens to the last that closes", async () => {
  Object.assign(clock, { calls: [] });
  const [first, second] = [trace.start("tool", TOOL), trace.start("tool", { ...TOOL, origin: "localhost:8083" })];
  assert.equal(action.timeoutMs, 300_000);
  trace.end(second, { resultPreview: "" });
  assert.deepEqual(clock.calls, ["pause"]);
  await engine.requestConsent({ peerOrigin: HOST }, composition); // the runtime starts the clock again after a card
  assert.deepEqual(clock.calls.splice(0), ["pause", "pause"]);
  trace.end(first, { resultPreview: "" });
  assert.deepEqual(clock.calls, ["resume"]);
});

test("a second message cannot start while the first one runs, and can after it, even a failed one", async () => {
  let finish;
  const one = { ...engine, runTurn: () => new Promise((resolve, reject) => (finish = { resolve, reject })) };
  one.streamTurn = (text) => one.runTurn(text);
  follow(one, new TraceBus(), {});
  for (const end of ["resolve", "reject"]) {
    const first = one.streamTurn("Reserve item 1");
    assert.throws(() => one.streamTurn("Reserve item 1"), /still working/);
    finish[end](new Error("stopped"));
    await first.catch(() => {});
  }
  one.streamTurn("again");
});

test("a run's end: a name the model wrote is removed, and a failed one brings no code", async () => {
  engine.history = [{ role: "assistant", content: "Is it Metformin?" }];
  engine.slyData = { reservation: "OM-7K2F9Q · Old Mill Chemist", reservation_ends: "2099-12-23T11:00:00.000Z" };
  const run = trace.start("run");
  await search.reserve({ pharmacy: "old_mill", item: 1 });
  trace.note("sly_data_accepted", { peerOrigin: HOST, keys: ["reservation", "reservation_ends"] });
  trace.fail(run, new Error("stopped"));
  assert.deepEqual([engine.history[0].content, search.reservations], ["Is it [name removed]?", []]);
  Object.assign(engine, { history: [], slyData: {} });
});

test("the visitor's time in the window does not count against the agents", async (t) => {
  t.mock.timers.enable({ apis: ["Date"], now: Date.now() });
  await engine.requestConsent({ peerOrigin: HOST }, composition);
  const { deadline } = composition;
  const span = trace.start("tool", TOOL);
  t.mock.timers.tick(45_000);
  trace.end(span, { resultPreview: "" });
  assert.equal(composition.deadline - deadline, 45_000);
});

test("the record says which agent asked the AI", () => {
  const log = {};
  const bus = new TraceBus();
  follow({ ...engine }, bus, log);
  for (const [network, agent, text] of [["old_mill", "old_mill_counter", "Old Mill Chemist's agent"], ["sottovoce", "sottovoce_guide", "Sottovoce's guide"], ["sottovoce", "reservation_desk", "Sottovoce's reservation desk"]]) {
    bus.start("model_call", { parent: bus.start("agent", { network, agent }) });
    assert.equal(log.agent, text);
  }
});

test("a pharmacy is known by its whole address", async () => {
  const signals = [];
  const fetch = limitPharmacies(async (input, init) => signals.push(init?.signal));
  await fetch("http://localhost:80812/x", {});
  assert.deepEqual(signals, [undefined]);
});

test("the visitor is never asked to send a sealed reservation to another pharmacy, or anything to a stranger", async () => {
  const run = trace.start("run");
  let cards = 0;
  const asks = { ...turns, history: [], slyData: {}, requestConsent: async () => (cards++, "allow"), actions: engine.actions };
  follow(asks, new TraceBus(), {});
  assert.equal((await search.reserve({ pharmacy: "old_mill", item: 1 })).ok, true);
  assert.equal(await asks.requestConsent({ peerOrigin: "localhost:8083" }, composition), "decline");
  assert.equal(await asks.requestConsent({ peerOrigin: "evil.example" }, composition), "decline");
  assert.equal(cards, 0);
  assert.equal(await asks.requestConsent({ peerOrigin: HOST }, composition), "allow");
  trace.end(run);
});

test("a request to a pharmacy ends after 12 seconds, and others are left alone", async (t) => {
  const timeout = new AbortController();
  t.mock.method(AbortSignal, "timeout", (ms) => (assert.equal(ms, 12_000), timeout.signal));
  const sent = [];
  const fetch = limitPharmacies(async (input, init) => sent.push(init?.signal));
  const own = new AbortController();
  await fetch("http://localhost:8082/agent-manifest.json", { credentials: "omit" });
  await fetch(new URL("http://localhost:8083/x"), { signal: own.signal });
  await fetch(new Request("http://localhost:8081/x"));
  await fetch("https://api.example/v1/chat/completions", {});
  assert.deepEqual(sent.map((s) => s?.aborted), [false, false, false, undefined]);
  own.abort();
  assert.deepEqual(sent.map((s) => s?.aborted), [false, true, false, undefined]);
  timeout.abort();
  assert.deepEqual(sent.map((s) => s?.aborted), [true, true, true, undefined]);
});

test("the announcement says which pharmacies are missing from the results", () => {
  const has = (...found) => ({ asked: true, answered: true, items: found.map((availability) => ({ availability })) });
  const [silent, skipped] = [{ asked: true, answered: false }, { asked: false, answered: false }];
  for (const [items, rows, text] of [
    [[1, 2], [has("now", "not_listed"), has("tomorrow", "now"), has("not_listed", "not_listed")], "Results are in: item 1 at 2 pharmacies, item 2 at 1 pharmacy."],
    [[1], [has("now"), silent, silent], "Results are in: item 1 at 1 pharmacy. 2 pharmacies did not answer."],
    [[1], [has("not_listed"), silent, skipped], "Results are in: item 1 at no pharmacies. 1 pharmacy did not answer. 1 pharmacy was not asked."],
    [[1], [silent, silent, silent], "No pharmacy answered. Try again later."],
    [[1], [silent, skipped, skipped], "No pharmacy answered. Try again later."],
    [[1], [skipped, skipped, skipped], "No pharmacy was asked."],
  ]) assert.equal(resultsText(items, rows), text);
});

test("when the assistant fails before any answer is open, the page offers to ask itself", async () => {
  const nodes = {};
  const before = globalThis.document;
  const node = () => ({ hidden: true, textContent: "", querySelector: () => null });
  globalThis.document = { getElementById: (id) => (nodes[id] ??= node()) };
  globalThis.IntersectionObserver = class { observe() {} disconnect() {} };
  const fail = async (openIt) => {
    const run = trace.start("run");
    assert.equal(nodes.direct.hidden, true, "a new message takes the offer away");
    const { sly_data: { sealed_searches: searches } } = await search.seal();
    trace.start("remote_call", { peerOrigin: HOST, requestPayload: { sly_data: { sealed_searches: {} } } });
    if (openIt) await search.open({ sealed_answer_old_mill: await pharmacies.answer("old_mill", searches) });
    trace.fail(run, new Error("90 seconds"));
    return !nodes.direct.hidden;
  };
  assert.deepEqual([await fail(false), await fail(true)], [true, false]);
  const run = trace.start("run");
  trace.fail(run, new Error("no search in it"));
  assert.equal(nodes.direct.hidden, true);
  globalThis.document = before;
});

test("when the assistant runs out of time after pharmacies answered, the page shows their answers", async () => {
  const before = globalThis.document;
  const pharmacies = await openPharmacies(); // the tests above used up the searches a visitor gets
  const nodes = {};
  globalThis.document = { getElementById: (id) => (nodes[id] ??= { hidden: true, textContent: "", querySelector: () => null }) };
  let given;
  const page = { ...engine, ...turns, resolveRemote: async (base) => ({ base, invoke: async () => ({ result: {}, slyData: given[base] }) }) };
  const bus = new TraceBus();
  follow(page, bus, {});
  const ask = async (change = () => {}) => {
    const run = bus.start("run");
    const { sly_data: { sealed_searches: searches } } = await search.seal();
    const own = async (id) => ({ [`sealed_answer_${id}`]: await pharmacies.answer(id, searches) });
    given = { "http://localhost:8082": await own("old_mill"), "http://localhost:8083": await own("lantern") };
    change(given);
    for (const [base, slyData] of Object.entries(given)) {
      const peerOrigin = new URL(base).host;
      bus.start("remote_call", { peerOrigin, requestPayload: { sly_data: { sealed_searches: {} } } });
      await (await page.resolveRemote(base)).invoke();
      bus.note("sly_data_accepted", { peerOrigin, keys: Object.keys(slyData) });
    }
    bus.fail(run, new Error("90 seconds"));
    assert.equal(search.locked, false);
    await new Promise((done) => setTimeout(done, 50));
    return search.results().map((r) => (r.answered ? r.items[0].availability : r.asked ? "silent" : "not asked"));
  };
  search.remove(FOCUS);
  search.add(FOCUS);
  assert.deepEqual(await ask(), ["not asked", "now", "not_listed"]);
  assert.match(nodes["panel-note"].textContent, /^The assistant did not finish, but the answers are here\. Results are in: item 1 at 1 pharmacy\./);
  assert.equal(nodes.direct.hidden, true);
  assert.equal(search.direct, false);
  // One pharmacy also writes another's answer: the page shows neither as true.
  assert.deepEqual(await ask((all) => (all["http://localhost:8083"].sealed_answer_old_mill = all["http://localhost:8082"].sealed_answer_old_mill)), ["not asked", "silent", "not_listed"]);
  globalThis.document = before;
});
