import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { MAX_COUNTS, MAX_HOLDS, PharmacyServer } from "../pharmacy-server.js";
import { openAnswer, sealLetter, sealSearch } from "../sealed-search.js";

const ROOT = fileURLToPath(new URL("../../", import.meta.url));
const HERE = "https://old-mill.example";
const memory = () => {
  const map = new Map();
  return { map, get: async (k) => structuredClone(map.get(k)), put: async (k, v) => void map.set(k, structuredClone(v)), delete: async (k) => map.delete(k) };
};
/** Storage that answers after 0 to 4 ms, like a real one, so that requests can overtake each other. */
const slowMemory = () => {
  const { map, ...storage } = memory();
  const late = (work) => async (...args) => {
    await new Promise((resolve) => setTimeout(resolve, Math.random() * 4));
    return work(...args);
  };
  return { map, ...Object.fromEntries(Object.entries(storage).map(([name, work]) => [name, late(work)])) };
};
const STOCK = [{ id: "methylphenidate-18", now: 1, tomorrow: true }, { id: "semaglutide-1", now: 1, tomorrow: false }];
const DAY = [["09:00", "17:00"]];
const SHOP = { shop: "old_mill", timeZone: "Europe/London", hours: { mon: DAY, tue: DAY, wed: DAY, thu: DAY, fri: DAY } };
const MINUTE = 60_000;

function open(options = {}) {
  const clock = { time: Date.parse("2027-01-11T10:00Z") }; // a Monday
  const storage = options.storage ?? memory();
  const server = new PharmacyServer({ shop: SHOP, stock: STOCK, storage, now: () => clock.time });
  const post = async (path, body, { origin = HERE, client = "a" } = {}) => {
    const headers = origin ? { Origin: origin } : {};
    const res = await server.handle(new Request(HERE + path, { method: "POST", headers, body: typeof body === "string" ? body : JSON.stringify(body) }), client);
    const text = await res.text();
    return { status: res.status, text, body: JSON.parse(text), headers: res.headers };
  };
  const key = async () => (await server.keys()).publicKey;
  const letter = async (item, shop = "old_mill") => sealLetter({ item }, await key(), shop);
  const search = async (ids, options) => {
    const { request, state } = await sealSearch(ids.flatMap((id) => [`have:${id}`, `tomorrow:${id}`]), "old_mill");
    return (await openAnswer((await post("/api/answer", request, options)).body, state)).sort();
  };
  return { clock, storage, server, post, key, letter, search };
}

test("a search finds what is listed, and only that", async () => {
  const shop = open();
  assert.deepEqual(await shop.search(["methylphenidate-18", "clozapine-100"]), ["have:methylphenidate-18"]);
});

test("a reservation is opened, held and taken off the shelf until it expires", async () => {
  const shop = open();
  const letter = await shop.letter("methylphenidate-18");
  assert.deepEqual((await shop.post("/api/open", letter)).body, { ok: true, name: "Methylphenidate", form: "18 mg prolonged-release tablets", when: "now", heldUntil: "2027-01-11T12:00:00.000Z" });
  const { body, text } = await shop.post("/api/reserve", { letter, when: "now" });
  assert.equal(body.ok, true);
  assert.match(body.code, /^OM-[A-Z2-9]{6}$/);
  assert.equal(body.heldUntil, "2027-01-11T12:00:00.000Z");
  assert.doesNotMatch(text, /methylphenidate/i);
  assert.deepEqual((await shop.post("/api/reserve", { letter, when: "now" })).body, body, "the same letter gets the same code");
  assert.deepEqual(await shop.search(["methylphenidate-18"]), ["tomorrow:methylphenidate-18"]);
  shop.clock.time += 120 * MINUTE - 1;
  assert.deepEqual(await shop.search(["methylphenidate-18"]), ["tomorrow:methylphenidate-18"]);
  shop.clock.time += 1;
  assert.deepEqual(await shop.search(["methylphenidate-18"]), ["have:methylphenidate-18"]);
});

test("a hold made after closing time lasts until the shop has been open for two hours", async () => {
  const shop = open();
  shop.clock.time = Date.parse("2027-01-15T22:00Z"); // Friday night
  const [shelf, order] = [await shop.letter("semaglutide-1"), await shop.letter("methylphenidate-18")];
  for (const path of ["/api/open", "/api/reserve"]) {
    const { body } = await shop.post(path, path === "/api/open" ? shelf : { letter: shelf, when: "now" });
    assert.equal(body.heldUntil, "2027-01-18T11:00:00.000Z");
  }
  await shop.post("/api/reserve", { letter: await shop.letter("methylphenidate-18"), when: "now" }); // the last pack
  shop.clock.time = Date.parse("2027-01-18T10:59Z");
  assert.deepEqual(await shop.search(["semaglutide-1"]), []);
  const { body } = await shop.post("/api/open", order);
  assert.deepEqual([body.when, body.heldUntil], ["tomorrow", "2027-01-19T11:00:00.000Z"]);
  shop.clock.time += MINUTE;
  assert.deepEqual(await shop.search(["semaglutide-1"]), ["have:semaglutide-1"]);
});

test("opening a letter again shows the hold it already has, also when that was the last pack", async () => {
  const shop = open();
  const letter = await shop.letter("semaglutide-1");
  const { body: hold } = await shop.post("/api/reserve", { letter, when: "now" });
  shop.clock.time += 30 * MINUTE;
  const { body } = await shop.post("/api/open", letter);
  assert.deepEqual(body, { ok: true, name: "Semaglutide", form: "1 mg pens", when: "now", code: hold.code, heldUntil: hold.heldUntil });
  const other = (await shop.post("/api/open", await shop.letter("semaglutide-1"))).body;
  assert.deepEqual(other, { ok: false, reason: "It is no longer available here." });
});

test("a shop without opening hours is refused at the start", () => {
  assert.throws(() => new PharmacyServer({ shop: { ...SHOP, hours: {} }, stock: STOCK, storage: memory() }), /never opens/);
});

test("two patients cannot hold the same last pack", async () => {
  for (let round = 0; round < 8; round += 1) {
    const shop = open({ storage: slowMemory() });
    const letters = await Promise.all([1, 2, 3].map(() => shop.letter("semaglutide-1")));
    const results = await Promise.all(letters.map((letter) => shop.post("/api/reserve", { letter, when: "now" })));
    assert.equal(results.filter((r) => r.body.ok).length, 1);
    assert.equal(shop.storage.map.get("holds").length, 1);
    for (const r of results) assert.doesNotMatch(r.text, /semaglutide/i);
  }
});

test("an order for tomorrow does not use up the shelf", async () => {
  const shop = open();
  for (const when of ["now", "tomorrow"]) {
    const { body } = await shop.post("/api/reserve", { letter: await shop.letter("methylphenidate-18"), when });
    assert.equal(body.ok, true);
  }
  shop.clock.time += 120 * MINUTE; // the pack from the shelf is free again, and the order still stands
  assert.deepEqual((await shop.server.holds()).map((h) => h.when), ["tomorrow"]);
  assert.deepEqual(await shop.search(["methylphenidate-18"]), ["have:methylphenidate-18"]);
});

test("the pharmacy holds at most 200 packs for everybody together", async () => {
  const shop = open();
  assert.equal(MAX_HOLDS, 200);
  const until = shop.clock.time + 60 * MINUTE;
  const others = Array.from({ length: MAX_HOLDS - 1 }, (_, i) => ({ key: `key ${i}`, id: "methylphenidate-18", when: "tomorrow", by: `visitor ${i}`, code: "OM-AAAAAA", until }));
  await shop.storage.put("holds", others);
  const reserve = async (client) => (await shop.post("/api/reserve", { letter: await shop.letter("methylphenidate-18"), when: "now" }, { client })).body;
  assert.equal((await shop.post("/api/reserve", { letter: await shop.letter("semaglutide-1"), when: "now" })).body.ok, true, "the 200th");
  const refused = await reserve("b");
  assert.deepEqual(refused, { ok: false, reason: "This pharmacy cannot take more reservations right now." });
  assert.equal((await shop.server.holds()).length, MAX_HOLDS);
  shop.clock.time = until;
  assert.equal((await reserve("b")).ok, true);
});

test("a change since the patient looked is refused, not swapped", async () => {
  const shop = open();
  const [first, second] = [await shop.letter("methylphenidate-18"), await shop.letter("methylphenidate-18")];
  await shop.post("/api/reserve", { letter: first, when: "now" });
  assert.equal((await shop.post("/api/reserve", { letter: second, when: "now" })).body.ok, false);
  assert.equal((await shop.post("/api/reserve", { letter: second, when: "tomorrow" })).body.ok, true);
});

test("unreadable requests get 400 and hold nothing", async () => {
  const shop = open();
  const good = await shop.letter("methylphenidate-18");
  const bodies = ["", "not json", "null", "[]", { v: 1, points: [] }, { ...good, from: 7 }, await shop.letter("methylphenidate-18", "lantern"), await shop.letter("not-a-medicine"),
    await sealLetter(undefined, await shop.key(), "old_mill")]; // sealed to us, with no JSON inside
  for (const path of ["/api/answer", "/api/open", "/api/reserve"]) {
    for (const body of bodies) {
      const wrapped = path === "/api/reserve" && typeof body === "object" ? { letter: body, when: "now" } : body;
      const { status, text } = await shop.post(path, wrapped, { client: `${path}${bodies.indexOf(body)}` });
      assert.equal(status, 400, `${path} ${JSON.stringify(body)}`);
      assert.doesNotMatch(text, /methylphenidate|not-a-medicine/);
    }
  }
  assert.equal(shop.storage.map.has("holds"), false);
});

test("other sites, wrong methods, long bodies and unknown paths are refused", async () => {
  const shop = open();
  const letter = await shop.letter("methylphenidate-18");
  for (const origin of ["https://elsewhere.example", "null", null]) assert.equal((await shop.post("/api/reserve", { letter, when: "now" }, { origin })).status, 403);
  assert.equal((await shop.post("/api/answer", "x".repeat(5000))).status, 413);
  assert.equal((await shop.post("/api/stock", {})).status, 404);
  assert.equal((await shop.post("/api/constructor", {})).status, 404);
  assert.equal((await shop.server.handle(new Request(`${HERE}/api/key`), "a")).status, 404);
  const get = await shop.server.handle(new Request(`${HERE}/api/answer`), "a");
  assert.equal(get.status, 405);
  assert.equal(get.headers.get("Access-Control-Allow-Origin"), null);
});

test("one visitor is slowed down, others are not", async () => {
  const shop = open();
  for (let i = 0; i < 12; i += 1) assert.equal((await shop.post("/api/answer", "{}")).status, 400);
  assert.equal((await shop.post("/api/answer", "{}")).status, 429);
  assert.equal((await shop.post("/api/answer", "{}", { client: "b" })).status, 400);
  shop.clock.time += 600_000;
  assert.equal((await shop.post("/api/answer", "{}")).status, 400);
});

test("each path has its own limit", async () => {
  const shop = open();
  for (const [path, limit] of [["/api/answer", 12], ["/api/open", 30], ["/api/reserve", 10]]) {
    for (let i = 0; i < limit; i += 1) assert.equal((await shop.post(path, "{}")).status, 400, `${path}, request ${i + 1}`);
    assert.equal((await shop.post(path, "{}")).status, 429, path);
  }
});

test("the limit survives a restart, and one IPv6 connection is one visitor", async () => {
  const storage = memory();
  const ask = (client) => open({ storage }).post("/api/answer", "{}", { client }); // a new server each time
  for (let i = 0; i < 12; i += 1) assert.equal((await ask(`2001:db8:0:7::${i}`)).status, 400);
  assert.equal((await ask("2001:DB8::7:1:2:3:4")).status, 429, "the same /64, written another way");
  assert.equal((await ask("2001:db8:0:8::1")).status, 400);
  for (let i = 0; i < 12; i += 1) assert.equal((await ask("::ffff:203.0.113.7")).status, 400);
  assert.equal((await ask("203.0.113.7")).status, 429);
  assert.equal((await ask("::ffff:203.0.113.8")).status, 400);
});

test("a full list of visitors refuses only newcomers, and starts again with the next window", async () => {
  const shop = open();
  const ask = async (client) => (await shop.post("/api/answer", "{}", { client })).status;
  assert.equal(await ask("a"), 400);
  const visitors = await shop.storage.get("visitors");
  for (let i = 1; i < MAX_COUNTS; i += 1) visitors.counts[String(i).padStart(16, "x")] = 1;
  await shop.storage.put("visitors", visitors);
  assert.equal(await ask("b"), 429);
  assert.equal(await ask("a"), 400);
  const stored = await shop.storage.get("visitors");
  assert.equal(Object.keys(stored.counts).length, MAX_COUNTS);
  assert.ok(JSON.stringify(stored).length < 128 * 1024, "the strictest limit Cloudflare has for one value");
  shop.clock.time += 600_000;
  assert.equal(await ask("b"), 400);
});

test("one visitor holds at most 4 packs, a whole list, others are not affected", async () => {
  const shop = open();
  const reserve = async (letter, when, client) => (await shop.post("/api/reserve", { letter, when }, { client })).body;
  const letters = [];
  for (let i = 0; i < 6; i += 1) letters.push(await shop.letter("methylphenidate-18"));
  const first = await reserve(letters[0], "now", "2001:db8:0:7::1");
  for (const i of [1, 2, 5]) assert.equal((await reserve(letters[i], "tomorrow", `2001:db8:0:7::${i + 1}`)).ok, true);
  const refused = await reserve(letters[3], "tomorrow", "2001:db8:0:7::4");
  assert.equal(refused.ok, false);
  assert.match(refused.reason, /already 4 reservations/);
  assert.doesNotMatch(refused.reason, /methylphenidate/i);
  assert.deepEqual(await reserve(letters[0], "now", "2001:db8:0:7::1"), first, "a letter that has a hold keeps its code");
  assert.equal((await reserve(letters[4], "tomorrow", "2001:db8:0:8::1")).ok, true);
  assert.doesNotMatch(JSON.stringify([...shop.storage.map]), /2001|db8/);
  shop.clock.time += 120 * MINUTE; // the first one ends
  assert.equal((await reserve(letters[3], "now", "2001:db8:0:7::4")).ok, true);
  assert.equal((await reserve(await shop.letter("methylphenidate-18"), "tomorrow", "2001:db8:0:7::4")).ok, false);
});

test("holds that ended are deleted at their time, and the salt with the last one", async () => {
  const alarms = [];
  const storage = { ...memory(), setAlarm: async (time) => void alarms.push(time) };
  const shop = open({ storage });
  const start = shop.clock.time;
  const wake = async () => {
    const time = alarms.at(-1);
    alarms.length = 0;
    shop.clock.time = time;
    await shop.server.forgetExpired();
    return time;
  };
  await shop.post("/api/reserve", { letter: await shop.letter("methylphenidate-18"), when: "now" });
  await shop.post("/api/reserve", { letter: await shop.letter("methylphenidate-18"), when: "tomorrow" });
  assert.equal(await wake(), start + 10 * MINUTE, "first the counts");
  assert.equal(storage.map.has("visitors"), false);
  assert.equal(storage.map.get("holds").length, 2);
  assert.equal(await wake(), start + 120 * MINUTE, "then the first hold");
  assert.deepEqual(storage.map.get("holds").map((h) => h.when), ["tomorrow"]);
  assert.equal(await wake(), Date.parse("2027-01-12T11:00Z"), "then the last");
  assert.deepEqual([...storage.map.keys()], ["keys"]);
  assert.deepEqual(alarms, [], "nothing is left to forget");
});

test("a new visitors window does not put off the end of a hold", async () => {
  const alarms = [];
  const shop = open({ storage: { ...memory(), setAlarm: async (time) => void alarms.push(time) } });
  await shop.post("/api/reserve", { letter: await shop.letter("semaglutide-1"), when: "now" });
  const end = shop.clock.time + 120 * MINUTE;
  shop.clock.time = end - MINUTE;
  await shop.post("/api/answer", "{}");
  assert.equal(alarms.at(-1), end);
});

test("no address is stored, and the counts go after 10 minutes", async () => {
  const alarms = [];
  const storage = { ...memory(), setAlarm: async (time) => void alarms.push(time) };
  const shop = open({ storage });
  for (let i = 0; i < 3; i += 1) await shop.post("/api/answer", "{}", { client: "203.0.113.7" });
  assert.ok(storage.map.has("visitors"));
  assert.doesNotMatch(JSON.stringify([...storage.map]), /203\.0/);
  assert.deepEqual(alarms, [shop.clock.time + 600_000]);
  await shop.server.forgetExpired();
  assert.ok(storage.map.has("visitors"), "not before its time");
  [shop.clock.time] = alarms;
  await shop.server.forgetExpired();
  assert.equal(storage.map.has("visitors"), false);
});

test("the key survives a restart, and only the public half leaves", async () => {
  const storage = memory();
  const [first, second] = await Promise.all([open({ storage }).key(), open({ storage: { ...memory() } }).key()]);
  assert.notEqual(first, second);
  assert.equal(await open({ storage }).key(), first);
  const { request } = await sealSearch([], "old_mill");
  const { body, text } = await open({ storage }).post("/api/answer", request);
  assert.deepEqual(Object.keys(body), ["v", "twice", "listed", "publicKey"]);
  assert.equal(body.publicKey, first);
  assert.ok(!text.includes((await storage.get("keys")).privateKey.d));
});

test("the Cloudflare entry of each pharmacy routes files and /api/", async () => {
  for (const name of ["old_mill", "harbour_street", "lantern"]) {
    const { default: worker, Counter } = await import(`../../servers/${name}/worker.js`);
    const storage = memory();
    const counter = new Counter({ storage });
    const env = { ASSETS: { fetch: async () => new Response("page") }, COUNTER: { idFromName: (n) => n, get: () => counter } };
    assert.equal(await (await worker.fetch(new Request(`${HERE}/`), env)).text(), "page");
    const { request } = await sealSearch([], name);
    const answer = await worker.fetch(new Request(`${HERE}/api/answer`, { method: "POST", headers: { Origin: HERE }, body: JSON.stringify(request) }), env);
    assert.ok((await answer.json()).publicKey);
    await storage.put("holds", [{ until: 0 }]);
    await counter.alarm();
    assert.equal(storage.map.has("holds"), false);
  }
});

test("the local server serves the site and the API over HTTP", async (t) => {
  const folder = await mkdtemp(join(tmpdir(), "pharmacy-"));
  await writeFile(join(folder, "agent-manifest.json"), "{}");
  await writeFile(join(folder, "index.html"), "hello");
  const child = spawn(process.execPath, [join(ROOT, "scripts/serve_pharmacy.mjs"), folder, join(ROOT, "servers/lantern/stock.js"), "--port", "0"]);
  t.after(async () => { child.kill(); await rm(folder, { recursive: true }); });
  const base = await new Promise((resolve, reject) => {
    child.stdout.on("data", (d) => resolve(/http:\S+(?=\/)/.exec(d)[0]));
    child.stderr.on("data", (d) => reject(new Error(String(d))));
  });
  assert.equal(await (await fetch(`${base}/`)).text(), "hello");
  assert.equal((await fetch(`${base}/agent-manifest.json`)).headers.get("Access-Control-Allow-Origin"), "*");
  assert.equal((await fetch(`${base}/../servers/lantern/stock.js`)).status, 404);
  const { request, state } = await sealSearch(["have:lamotrigine-100", "have:methylphenidate-18"], "lantern");
  const res = await fetch(`${base}/api/answer`, { method: "POST", headers: { Origin: base }, body: JSON.stringify(request) });
  assert.deepEqual(await openAnswer(await res.json(), state), ["have:lamotrigine-100"]);
  assert.equal((await fetch(`${base}/api/answer`, { method: "POST", headers: { Origin: base }, body: "x".repeat(9000) })).status, 413);
});
