// The network, its actions and whole messages through the real runtime, with a scripted model.
// The pharmacies' own agents are replaced by stubs in front of their real servers.
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { ActionRegistry } from "../../sites/sottovoce/runtime/actions.js";
import { AgentNetwork, validateNetwork } from "../../sites/sottovoce/runtime/kernel.js";
import { buildToolTable, runAgent } from "../../sites/sottovoce/runtime/runner.js";
import { TraceBus } from "../../sites/sottovoce/runtime/trace.js";
import { CATALOGUE } from "../../sites/sottovoce/kit/catalogue.js";
import { countNames } from "../../sites/sottovoce/app/names.js";
import { findPharmacy, pharmacyAt, PHARMACIES } from "../../sites/sottovoce/app/pharmacies.js";
import { registerActions } from "../../sites/sottovoce/site-actions.js";
import { searchAt, startSearch } from "./helpers.mjs";
import { ScriptedModel } from "./scripted_model.mjs";

const BASE = "http://127.0.0.1:8080";
const NAME = "sottovoce";
const file = (path) => readFile(new URL(path, import.meta.url), "utf8");
const config = JSON.parse(await file(`../../sites/sottovoce/${NAME}.network.json`));
const manifest = JSON.parse(await file("../../sites/sottovoce/agent-manifest.json"));
const network = new AgentNetwork(config, NAME);
const SHOPS = PHARMACIES.map((p) => p.id);
const SEARCH = "Please answer the sealed search that comes with this request.";
const RESERVE = "Please reserve the sealed item that comes with this request. The visitor will check it in your window.";
const LINE = "OM-7K2F9Q · Old Mill Chemist · collect by Wed 23 Dec, 11:00 GMT";
const ENDS = "2099-12-23T11:00:00.000Z";

/** ScriptedModel plays one tool call per reply. A step {together: [...]} plays several. */
class Model extends ScriptedModel {
  async chat(request) {
    const step = this.steps[this.calls.length];
    const reply = await super.chat(request);
    if (!step.together) return reply;
    const toolCalls = step.together.map((call, i) => ({ id: `call-${this.calls.length}-${i}`, type: "function", function: { name: call.tool, arguments: JSON.stringify(call.arguments ?? {}) } }));
    return { content: "", toolCalls };
  }
}

function registry(search) {
  const actions = new ActionRegistry();
  registerActions({ register: (definition) => actions.register({ base: BASE, network: NAME }, definition) }, search);
  return actions;
}

/** Send one message to the guide. `partner(shop, request)` stands for a pharmacy's agent. */
async function send(page, text, steps, { partner, decline = [] } = {}) {
  const llm = new Model(steps);
  const cards = [];
  const requests = [];
  page.search.beginMessage();
  const trace = new TraceBus();
  trace.addEventListener("event", ({ detail }) => detail.kind === "sly_data_accepted" && page.search.noteWritten(pharmacyAt(detail.peerOrigin).id, detail.keys));
  const ctx = {
    network, manifest, llm,
    actions: registry(page.search),
    baseOrigin: BASE, displayOrigin: "127.0.0.1:8080",
    trace, slyData: {}, history: [], isTop: true, frontMan: network.findFrontMan(),
    composition: { remoteCalls: 0, peerCalls: new Map(), maxRemoteCalls: 4, maxCallsPerPeer: 1, agentCalls: 0, maxAgentCalls: 24, deadline: Infinity }, // as in engine.js
    confirmWebsiteActions: async () => assert.fail("no action here needs a confirmation"),
    requestConsent: async (card) => {
      if (!page.search.mayContact(pharmacyAt(card.peerOrigin).id)) return "decline"; // as follow.js does
      cards.push(card);
      return decline.includes(card.peerLabel) ? "decline" : "accept";
    },
    resolveRemote: async (url) => ({
      invoke: async (request) => {
        const { id } = PHARMACIES.find((p) => url === `${p.origin}/${p.id}`);
        requests.push({ id, request });
        page.search.noteAsked(id, Object.keys(request.sly_data));
        for (const key of Object.keys(request.sly_data)) page.search.noteReceived(id, key);
        return partner(id, request);
      },
    }),
  };
  const result = await runAgent(ctx, ctx.frontMan, text, null, []);
  page.search.endMessage(ctx.slyData);
  return { llm, cards, requests, slyData: ctx.slyData, result };
}

/** What a pharmacy's agent does with a sealed search. */
const counter = (page) => async (id, { sly_data: { sealed_searches: searches } }) => ({
  result: "The sealed answer is on its way. Open today until 18:30.",
  slyData: { [`sealed_answer_${id}`]: await page.pharmacies.answer(id, searches), reservation: "a pharmacy cannot plant this in a search" },
});

/** No name, form or id of any medicine in anything a model or a consent card got. */
function assertNoMedicine({ llm, cards }) {
  const text = JSON.stringify([llm.calls, cards]);
  assert.equal(countNames(text), 0);
  for (const { id, form } of CATALOGUE) assert.ok(!text.includes(id) && !text.includes(form), id);
}

/** The tool result the model read last before its reply number `call`, from 0. */
const lastResult = ({ llm }, call) => JSON.parse(llm.calls[call].messages.at(-1).content);

const askAll = { together: SHOPS.map((tool) => ({ tool, arguments: { request: SEARCH } })) };

test("the network is valid and matches the manifest", () => {
  assert.deepEqual(validateNetwork(network).errors, []);
  assert.equal(network.findFrontMan(), "sottovoce_guide");
  assert.deepEqual(manifest.networks[0].sample_queries, config.metadata.sample_queries);
  assert.deepEqual(manifest.allowed_peers, PHARMACIES.map((p) => p.origin));
  assert.equal(manifest.peer_policy.mode, "closed");
  assert.deepEqual(config.link_labels, Object.fromEntries(PHARMACIES.map((p) => [`${p.origin}/${p.id}`, p.name])));
});

test("every registered action is listed, local and a read, and every website tool exists", () => {
  const entries = [...registry().entries.values()];
  assert.deepEqual(entries.map((e) => e.name).sort(), [...manifest.actions.agentTools].sort());
  for (const e of entries) assert.deepEqual([e.effect, e.availability], ["read", "local-only"]);
  const used = config.tools.flatMap((t) => t.tools ?? []).filter((t) => t.startsWith("website_"));
  assert.deepEqual([...new Set(used)].sort(), entries.map((e) => `website_${e.name}`).sort());
});

test("no published agent file names a medicine", async () => {
  for (const path of [`../../sites/sottovoce/${NAME}.hocon`, `../../sites/sottovoce/${NAME}.network.json`, "../../sites/sottovoce/agent-manifest.json", "../../sites/sottovoce/agent-mcp.json", "../../sites/sottovoce/bridge/agent-manifest.json"]) {
    assert.equal(countNames(await file(path)), 0, path);
  }
});

test("each agent gets its own tools, and the consent card shows the whole request", async () => {
  const page = await startSearch();
  const ctx = { network, manifest, actions: registry(page.search), baseOrigin: BASE, trace: new TraceBus(), isTop: true, frontMan: network.findFrontMan() };
  const tools = async (agent) => [...(await buildToolTable(ctx, network.getAgentSpec(agent), [], null)).toolByName.keys()].filter((t) => t !== "render_cruse").sort();
  assert.deepEqual(await tools("sottovoce_guide"), [...SHOPS, "reservation_desk", "website_get_search_status", "website_open_answers", "website_plan_visit", "website_seal_search"].sort());
  assert.deepEqual(await tools("reservation_desk"), [...SHOPS, "website_seal_reservation"].sort());
  for (const text of [SEARCH, RESERVE]) {
    assert.ok(text.length <= 140);
    assert.ok(config.tools.some((t) => t.instructions?.includes(text)), text);
  }
});

test("a whole search: three pharmacies at once, their answers opened here, no name in sight", async () => {
  const page = await startSearch("methylphenidate-18", "salbutamol-100");
  const turn = await send(page, "Who has items 1 and 2?", [{ tool: "website_seal_search" }, askAll, { tool: "website_open_answers" }, { text: "Old Mill Chemist has both today." }], { partner: counter(page) });
  assert.equal(turn.result.text, "Old Mill Chemist has both today.");
  assert.deepEqual(turn.cards.map((c) => [c.peerLabel, c.requestText]), PHARMACIES.map((p) => [p.name, SEARCH]));
  for (const { request } of turn.requests) assert.deepEqual(Object.keys(request.sly_data), ["sealed_searches"]);
  const opened = lastResult(turn, 3);
  assert.equal(opened.status, "succeeded");
  assert.deepEqual(opened.result.results.map((r) => r.items.map((i) => i.availability)), [["tomorrow", "not_listed"], ["now", "now"], ["not_listed", "tomorrow"]]);
  for (const { openNow } of opened.result.results) assert.match(openNow, /^(Open until|Closed)/);
  assert.match(turn.llm.calls[3].messages[0].content, /copy openNow/);
  assert.equal(turn.slyData.reservation, undefined);
  assertNoMedicine(turn);
  assert.doesNotMatch(JSON.stringify(turn.llm.calls), /"points"/);
});

test("one pharmacy declined and one down: the third still answers", async () => {
  const page = await startSearch("methylphenidate-18");
  const answer = counter(page);
  const partner = (id, request) => (id === "lantern" ? Promise.reject(new Error("fetch failed")) : answer(id, request));
  const turn = await send(page, "Who has item 1?", [{ tool: "website_seal_search" }, askAll, { tool: "website_open_answers" }, { text: "Old Mill Chemist." }], { partner, decline: ["Harbour Street Pharmacy"] });
  assert.deepEqual(turn.requests.map((r) => r.id).sort(), ["lantern", "old_mill"]);
  assert.deepEqual(lastResult(turn, 3).result.results.map((r) => r.answered), [false, true, false]);
  assert.deepEqual(page.search.results().map((r) => r.asked), [false, true, true]);
  assertNoMedicine(turn);
});

test("an empty list stops the search before any pharmacy is asked", async () => {
  const page = await startSearch();
  const turn = await send(page, "Who has item 1?", [{ tool: "website_seal_search" }, { text: "Nothing is picked yet." }]);
  assert.equal(lastResult(turn, 1).result.ok, false);
  assert.equal(turn.cards.length, 0);
});

test("a whole reservation: sealed to the chosen pharmacy, and the code reaches only the page", async () => {
  const page = await startSearch("salbutamol-100", "methylphenidate-18");
  await searchAt(page);
  const partner = async (id, { sly_data: slyData }) => {
    assert.deepEqual(Object.keys(slyData), ["sealed_reservation"]);
    const { shop, letter } = slyData.sealed_reservation;
    const opened = await (await page.pharmacies.call(shop, "open", letter)).json();
    assert.deepEqual([id, opened.name], ["old_mill", "Methylphenidate"]);
    const reserved = await (await page.pharmacies.call(shop, "reserve", { letter, when: opened.when })).json();
    assert.equal(reserved.ok, true);
    return { result: "Collect it by Wed 23 Dec, 11:00 GMT.", slyData: { reservation: LINE, reservation_ends: ENDS } };
  };
  const turn = await send(page, "Reserve item 2 at Old Mill Chemist.", [
    { tool: "reservation_desk", arguments: { request: "Reserve item 2 at old_mill." } },
    { tool: "website_seal_reservation", arguments: { pharmacy: "old_mill", item: 2 } },
    { tool: "old_mill", arguments: { request: RESERVE } },
    { text: "Item 2 is reserved at Old Mill Chemist. Collect it by Wed 23 Dec, 11:00 GMT." },
    { text: "Done. The code is on the page." },
  ], { partner });
  assert.deepEqual(turn.cards.map((c) => c.requestText), [RESERVE]);
  assert.equal(turn.slyData.reservation, LINE);
  assert.deepEqual(page.search.reservations, [{ id: "methylphenidate-18", pharmacy: "old_mill", text: LINE, ends: Date.parse(ENDS), ended: false }]);
  assertNoMedicine(turn);
  assert.doesNotMatch(JSON.stringify(turn.llm.calls), /7K2F9Q|ephemeral|"letter"/);
});

test("a reservation sealed for one pharmacy never reaches another, even when the model calls it", async () => {
  const page = await startSearch("salbutamol-100");
  await searchAt(page);
  const turn = await send(page, "Reserve item 1 at Old Mill.", [
    { tool: "reservation_desk", arguments: { request: "Reserve item 1 at old_mill." } },
    { tool: "website_seal_reservation", arguments: { pharmacy: "old_mill", item: 1 } },
    { tool: "lantern", arguments: { request: RESERVE } },
    { text: "Nothing was reserved." },
    { text: "Nothing was reserved." },
  ], { partner: () => assert.fail("the wrong pharmacy got the letter") });
  assert.deepEqual([turn.cards.length, turn.requests.length], [0, 0]);
});

test("a question with a time: the page plans one stop, and the model only reads it", async () => {
  const page = await startSearch("methylphenidate-18", "salbutamol-100");
  const now = Date.now();
  const answer = counter(page);
  const partner = async (id, request) => {
    const reply = await answer(id, request);
    reply.slyData[`sealed_answer_${id}`].times = { open: [[now - 3_600_000, now + 40 * 3_600_000]], holdMs: 7_200_000, tomorrow: null };
    return reply;
  };
  const turn = await send(page, "Tomorrow after 09:00, where can I collect both in one stop?", [{ tool: "website_seal_search" }, { tool: "website_plan_visit" }, askAll, { tool: "website_plan_visit", arguments: { day: "tomorrow", after: "09:00" } }, { text: "Old Mill Chemist has both." }], { partner });
  assert.match(lastResult(turn, 2).result.reason, /no pharmacy was asked/, "too early");
  const { status, result } = lastResult(turn, 4);
  assert.deepEqual([status, result.oneStop, result.stops[0].pharmacy, result.stops[0].items], ["succeeded", true, "Old Mill Chemist", [1, 2]]);
  assert.match(result.stops[0].arrive, / 09:00 /);
  assertNoMedicine(turn);
  const again = await send(page, "And after 6?", [{ tool: "website_plan_visit", arguments: { after: "6pm" } }, { text: "Which time?" }]);
  assert.match(lastResult(again, 1).result.reason, /HH:MM/);
});

test("the agents cannot reserve what the search did not find, or make up a pharmacy", async () => {
  const page = await startSearch("salbutamol-100");
  await searchAt(page);
  const turn = await send(page, "Reserve item 1 at Harbour Street.", [
    { tool: "reservation_desk", arguments: { request: "Reserve item 1 at harbour_street." } },
    { tool: "website_seal_reservation", arguments: { pharmacy: "harbour_street", item: 1 } },
    { tool: "website_seal_reservation", arguments: { pharmacy: "evil_shop", item: 1 } },
    { text: "Nothing was reserved." },
    { text: "Nothing was reserved." },
  ]);
  assert.match(lastResult(turn, 2).result.reason, /did not find item 1/);
  assert.match(JSON.stringify(turn.llm.calls[3].messages.at(-1)), /Error/);
  assert.equal(turn.cards.length, 0);
  assertNoMedicine(turn);
  assert.equal(findPharmacy("evil_shop"), null);
});
