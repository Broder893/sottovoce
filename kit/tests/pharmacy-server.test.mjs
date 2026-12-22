import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { PharmacyServer } from "../pharmacy-server.js";
import { openAnswer, sealLetter, sealSearch } from "../sealed-search.js";

const ROOT = fileURLToPath(new URL("../../", import.meta.url));
const HERE = "https://old-mill.example";
const memory = () => {
  const map = new Map();
  return { map, get: async (k) => structuredClone(map.get(k)), put: async (k, v) => void map.set(k, structuredClone(v)), delete: async (k) => map.delete(k) };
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
  const shop = open();
  const letters = await Promise.all([1, 2, 3].map(() => shop.letter("semaglutide-1")));
  const results = await Promise.all(letters.map((letter) => shop.post("/api/reserve", { letter, when: "now" })));
  assert.equal(results.filter((r) => r.body.ok).length, 1);
  for (const r of results) assert.doesNotMatch(r.text, /semaglutide/i);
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
  const bodies = ["", "not json", "null", "[]", { v: 1, points: [] }, { ...good, from: 7 }, await shop.letter("methylphenidate-18", "lantern"), await shop.letter("not-a-medicine")];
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

test("no address is stored, and the counts go after 10 minutes", async () => {
  const alarms = [];
  const storage = { ...memory(), setAlarm: async (time) => void alarms.push(time) };
  const shop = open({ storage });
  for (let i = 0; i < 3; i += 1) await shop.post("/api/answer", "{}", { client: "203.0.113.7" });
  assert.ok(storage.map.has("visitors"));
  assert.doesNotMatch(JSON.stringify([...storage.map]), /203\.0/);
  assert.deepEqual(alarms, [shop.clock.time + 600_000]);
  await shop.server.forgetVisitors();
  assert.ok(storage.map.has("visitors"), "not before its time");
  [shop.clock.time] = alarms;
  await shop.server.forgetVisitors();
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
    const counter = new Counter({ storage: memory() });
    const env = { ASSETS: { fetch: async () => new Response("page") }, COUNTER: { idFromName: (n) => n, get: () => counter } };
    assert.equal(await (await worker.fetch(new Request(`${HERE}/`), env)).text(), "page");
    const { request } = await sealSearch([], name);
    const answer = await worker.fetch(new Request(`${HERE}/api/answer`, { method: "POST", headers: { Origin: HERE }, body: JSON.stringify(request) }), env);
    assert.ok((await answer.json()).publicKey);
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
