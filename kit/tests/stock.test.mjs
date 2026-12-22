// The AI provider sees the results as "item 1: tomorrow, now, not listed". Somebody who also knows
// every pharmacy's stock could work back from that pattern, so each one must fit several medicines.
import assert from "node:assert/strict";
import test from "node:test";
import { CATALOGUE } from "../catalogue.js";
import { MAX_HOLDS, PharmacyServer } from "../pharmacy-server.js";

const servers = await Promise.all(["harbour_street", "old_mill", "lantern"].map(async (name) => {
  const { SHOP, STOCK } = await import(`../../servers/${name}/stock.js`);
  assert.equal(SHOP.shop, name);
  return new PharmacyServer({ shop: SHOP, stock: STOCK, storage: null });
}));
const pattern = (id) => servers.map((s) => s.availability(id, []) ?? "not listed").join(", ");

test("every pattern of results fits at least three different medicines", () => {
  const names = Map.groupBy(CATALOGUE, (m) => pattern(m.id));
  for (const [results, medicines] of names) {
    assert.ok(new Set(medicines.map((m) => m.name)).size >= 3, `${results}: only ${medicines.map((m) => m.id).join(", ")}`);
  }
});

test("reservations cannot empty a shelf, which would change its pattern", () => {
  for (const { shop, stock } of servers) for (const { id, now } of stock) assert.ok(now === 0 || now > MAX_HOLDS, `${shop.shop}: ${id}`);
});

test("the demo's item is where the script says", () => {
  assert.equal(pattern("methylphenidate-18"), "tomorrow, now, not listed");
});
