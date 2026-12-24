// The record of what the AI read, and the last barrier in front of it.
import assert from "node:assert/strict";
import test from "node:test";
import { CATALOGUE } from "../../sites/sottovoce/kit/catalogue.js";
import { placesOf } from "../../sites/sottovoce/app/ledger.js";
import { RequestLog } from "../../sites/sottovoce/app/request-log.js";

const CHAT = "https://api.otari.ai/api/v1/chat/completions";

function start() {
  const reached = [];
  const log = new RequestLog({ now: () => 1000 });
  const fetch = log.wrap(async (...args) => {
    reached.push(args);
    return new Response("ok");
  });
  const post = (body, url = CHAT) => fetch(url, { method: "POST", headers: { Authorization: "Bearer secret-key" }, body });
  return { log, fetch, post, reached };
}
const say = (content) => JSON.stringify({ model: "m", messages: [{ role: "user", content }] });

test("keeps the body exactly as sent, and never the key", async () => {
  const { log, post, reached } = start();
  log.agent = "Sottovoce, sottovoce guide";
  const body = say('Who has "item 1"?\n');
  assert.equal(await (await post(body)).text(), "ok");
  assert.equal(reached[0][1].body, body);
  assert.deepEqual(log.entries, [{ at: 1000, agent: "Sottovoce, sottovoce guide", host: "api.otari.ai", names: 0, stopped: false, body }]);
  assert.doesNotMatch(JSON.stringify(log.entries), /secret-key/);
});

test("stops every catalogue name and id before it leaves, and keeps no copy", async () => {
  const { log, post, reached } = start();
  for (const { id, name } of CATALOGUE) {
    for (const text of [name, name.toUpperCase(), id, `item 1 is ${name}.`]) {
      await assert.rejects(post(say(text)), (error) => !(error instanceof TypeError) && /did not send this/.test(error.message));
    }
  }
  assert.equal(reached.length, 0);
  assert.equal(log.stopped, CATALOGUE.length * 4);
  assert.equal(log.names, 0);
  assert.ok(log.entries.every((e) => e.names > 0 && !("body" in e)));
});

test("sees names hidden by JSON escapes, line breaks and tool calls", async () => {
  const { post, reached } = start();
  const escaped = say("metformin").replace("metformin", "\\u006detformin");
  const inTool = JSON.stringify({ messages: [{ role: "assistant", content: null, tool_calls: [{ function: { name: "x", arguments: '{"request":"Sertraline"}' } }] }] });
  for (const body of [escaped, say("insulin\nglargine"), inTool, "not json: Metformin"]) await assert.rejects(post(body), /did not send this/);
  assert.equal(reached.length, 0);
});

test("other requests pass untouched, and an unreadable one to the model does not", async () => {
  const { log, fetch, post, reached } = start();
  await fetch("http://localhost:8081/agent-manifest.json");
  await post("metformin", "http://localhost:8082/api/answer");
  assert.equal(reached.length, 2);
  await assert.rejects(post(new Blob(["x"])), /could not read/);
  await fetch(new Request(CHAT, { method: "POST", body: say("hello") }));
  assert.equal(log.sent.length, 1);
  assert.equal(log.sent[0].body, say("hello"));
});

test("the words searched for are counted in any case", () => {
  assert.deepEqual(placesOf("Item 1, item 2, ITEM", "item"), [0, 8, 16]);
  assert.deepEqual(placesOf("anything", ""), []);
});

test("a name in a key, an address with a query and a lower-case method do not get past the barrier", async () => {
  const { post, fetch, reached } = start();
  await assert.rejects(post(JSON.stringify({ messages: [{ role: "user", content: "hi", metformin: 1 }] })), /did not send this/);
  await assert.rejects(post(say("metformin"), `${CHAT}?key=1`), /did not send this/);
  await assert.rejects(fetch(CHAT, { method: "post", body: say("metformin") }), /did not send this/);
  assert.equal(reached.length, 0);
});
