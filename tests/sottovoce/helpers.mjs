import { PharmacyServer } from "../../kit/pharmacy-server.js";
import { openState } from "../../kit/pharmacy-site/hours.js";
import { PHARMACIES } from "../../sites/sottovoce/app/pharmacies.js";
import { PrivateSearch } from "../../sites/sottovoce/app/search.js";

// A stock for these tests, so they do not change with the demo's.
const [here, order] = [{ now: 5, tomorrow: true }, { now: 0, tomorrow: true }];
const STOCK = {
  harbour_street: { "methylphenidate-18": order, "metformin-500": here },
  old_mill: { "methylphenidate-18": here, "salbutamol-100": here, "estradiol-patch-50": order },
  lantern: { "salbutamol-100": order, "metformin-500": here },
};

function memory() {
  const map = new Map();
  return {
    get: async (key) => structuredClone(map.get(key)),
    put: async (key, value) => void map.set(key, structuredClone(value)),
  };
}

/** The three pharmacies' real servers, in memory. */
export async function openPharmacies() {
  const [servers, shops] = [{}, {}];
  for (const { id } of PHARMACIES) {
    const { SHOP } = await import(`../../sites/${id}/shop.js`);
    shops[id] = SHOP;
    servers[id] = new PharmacyServer({ shop: SHOP, stock: Object.entries(STOCK[id]).map(([item, line]) => ({ id: item, ...line })), storage: memory() });
  }
  const call = async (id, path, body) => {
    const { origin } = PHARMACIES.find((p) => p.id === id);
    const init = { method: "POST", headers: { Origin: origin, "Content-Type": "application/json" }, body: JSON.stringify(body) };
    return servers[id].handle(new Request(`${origin}/api/${path}`, init), "test-client");
  };
  /** What a pharmacy's own action does with sealed_searches. */
  const answer = async (id, searches) => ({ ...(await (await call(id, "answer", searches[id])).json()), hours: openState(Date.now(), shops[id]).text });
  return { call, answer };
}

/** The page's clock is `time` after now, in ms. */
export async function startSearch(...ids) {
  const clock = { time: 0 };
  const search = new PrivateSearch({ now: () => Date.now() + clock.time });
  for (const id of ids) search.add(id);
  return { search, clock, pharmacies: await openPharmacies() };
}

/** Seal, ask the given pharmacies, open. Returns what the agents would get. `change` edits the answers. */
export async function searchAt({ search, pharmacies }, shops = PHARMACIES.map((p) => p.id), change = () => {}) {
  search.beginMessage();
  const { sly_data: { sealed_searches: searches } } = await search.seal();
  const slyData = {};
  for (const id of shops) {
    search.noteAsked(id, ["sealed_searches"]);
    search.noteReceived(id, "sealed_searches");
    slyData[`sealed_answer_${id}`] = await pharmacies.answer(id, searches);
    search.noteWritten(id, [`sealed_answer_${id}`]);
  }
  change(slyData, searches);
  const opened = await search.open(slyData);
  search.endMessage();
  return opened;
}

/** Seal a reservation and hand it to a pharmacy's window. Returns the letter, or the refusal. */
export async function handOver(search, pharmacy, item) {
  search.beginMessage();
  const sealed = await search.reserve({ pharmacy, item });
  if (!sealed.ok) return sealed;
  search.noteAsked(pharmacy, ["sealed_reservation"]);
  search.noteReceived(pharmacy, "sealed_reservation");
  return sealed.sly_data.sealed_reservation.letter;
}
