// The search and the reservation without the assistant, with the bridge replaced by the
// pharmacies' real servers.
import assert from "node:assert/strict";
import test from "node:test";
import { reserveWithoutAi, searchWithoutAi } from "../../sites/sottovoce/app/direct.js";
import { PHARMACIES } from "../../sites/sottovoce/app/pharmacies.js";
import { search } from "../../sites/sottovoce/app/search.js";
import { ActionBridgeClient } from "../../sites/sottovoce/runtime/action-transport.js";
import { openPharmacies } from "./helpers.mjs";

const pharmacies = await openPharmacies();
const shopOf = (client) => PHARMACIES.find((p) => client.url === `${p.origin}/bridge/action-bridge.html`).id;
const down = new Set();
let inWindow; // what the pharmacy's window ends with
const log = [];
ActionBridgeClient.prototype.connect = async function connect(popup = false) {
  log.push([shopOf(this), popup]);
  if (down.has(shopOf(this))) throw new Error("Action bridge unavailable.");
};
ActionBridgeClient.prototype.request = async function request(type, { name, slyData }) {
  const id = shopOf(this);
  if (name === "answer_sealed_search") return { ok: true, sly_data: { [`sealed_answer_${id}`]: await pharmacies.answer(id, slyData.sealed_searches) } };
  assert.equal(slyData.sealed_reservation.shop, id);
  return inWindow(id, slyData.sealed_reservation.letter);
};
const row = (id) => search.results().find((r) => r.pharmacy === id);

test("every pharmacy is asked at once, in hidden frames, and one that is down is only silent", async () => {
  assert.match(await searchWithoutAi(), /^Pick a medicine first/);
  assert.deepEqual(log, []);
  search.add("methylphenidate-18");
  down.add("lantern");
  assert.equal(await searchWithoutAi(), "");
  assert.deepEqual(log.splice(0), PHARMACIES.map((p) => [p.id, false]));
  assert.deepEqual([row("old_mill").items[0].availability, row("lantern").answered, row("lantern").asked], ["now", false, true]);
  assert.deepEqual([search.direct, search.locked, search.sent.map((s) => s.pharmacy).sort()], [true, false, ["harbour_street", "old_mill"]]);
  down.clear();
});

test("a second press while the pharmacies are being asked does nothing", async () => {
  const [first, second] = await Promise.all([searchWithoutAi(), searchWithoutAi()]);
  assert.deepEqual([first, /still being asked/.test(second), log.splice(0).length], ["", true, 3]);
});

test("a reservation opens only that pharmacy's window, and every ending is told apart", async () => {
  inWindow = async () => ({ ok: false, reason: "The visitor did not confirm. Nothing was reserved." });
  assert.match(await reserveWithoutAi("old_mill", 1), /^You did not confirm/);
  assert.deepEqual([log.splice(0), search.lost.length], [[["old_mill", true]], 0]);

  inWindow = async () => { throw new Error("We could not check this request."); };
  assert.match(await reserveWithoutAi("old_mill", 1), /could not check/);
  assert.equal(search.lost.length, 0);

  inWindow = async () => { throw new Error("Action is not exposed to this caller."); };
  assert.match(await reserveWithoutAi("old_mill", 1), /did not accept the request\. Nothing was reserved/);
  assert.equal(search.lost.length, 0);

  down.add("old_mill");
  assert.match(await reserveWithoutAi("old_mill", 1), /window did not open\. Nothing was reserved/);
  assert.equal(search.lost.length, 0);
  down.clear();

  inWindow = async () => { throw new Error("Action bridge closed; outcome unknown."); };
  await reserveWithoutAi("old_mill", 1);
  assert.equal(search.lost.length, 1, "it may be on hold");

  const line = "OM-7K2F9Q · Old Mill Chemist · collect by Wed 23 Dec, 11:00 GMT";
  inWindow = async () => ({ ok: true, sly_data: { reservation: line, reservation_ends: "2099-12-23T11:00:00.000Z" } });
  assert.equal(await reserveWithoutAi("old_mill", 1), "");
  assert.deepEqual([search.reservations.map((r) => r.text), search.lost.length, search.locked], [[line], 0, false]);
  assert.match(await reserveWithoutAi("lantern", 1), /did not find item 1/);
});

test("the panel does not need the runtime to load", async () => {
  const { readFile } = await import("node:fs/promises");
  const seen = new Set();
  const visit = async (url) => {
    if (seen.has(url.href)) return;
    seen.add(url.href);
    for (const [, path] of (await readFile(url, "utf8")).matchAll(/^(?:import|export)\b[^;(]*?["'](\.[^"']+)["']/gm)) await visit(new URL(path, url));
  };
  await visit(new URL("../../sites/sottovoce/site.js", import.meta.url));
  assert.ok(seen.size > 10);
  assert.deepEqual([...seen].filter((href) => href.includes("/runtime/")), []);
});
