import { PharmacyServer } from "../../../kit/pharmacy-server.js";
import { PrivateSearch } from "../app/search.js";
import { PHARMACIES } from "../app/pharmacies.js";

function memory() {
  const map = new Map();
  return {
    get: async (key) => structuredClone(map.get(key)),
    put: async (key, value) => void map.set(key, structuredClone(value)),
  };
}

/** The three pharmacies' real servers with their real stock, in memory. */
export async function openPharmacies() {
  const servers = {};
  for (const { id } of PHARMACIES) {
    const { SHOP, STOCK } = await import(`../../../servers/${id}/stock.js`);
    servers[id] = new PharmacyServer({ shop: SHOP, stock: STOCK, storage: memory() });
  }
  const call = async (id, path, body) => {
    const { origin } = PHARMACIES.find((p) => p.id === id);
    const init = body && { method: "POST", headers: { Origin: origin, "Content-Type": "application/json" }, body: JSON.stringify(body) };
    return servers[id].handle(new Request(`${origin}/api/${path}`, init), "test-client");
  };
  /** What a pharmacy's own action does with sealed_searches. */
  const answer = async (id, searches) => (await call(id, "answer", searches[id])).json();
  /** A fetch that reaches these servers instead of the network. */
  const fetch = async (url) => {
    const { origin, pathname } = new URL(url);
    return call(PHARMACIES.find((p) => p.origin === origin).id, pathname.replace("/api/", ""));
  };
  return { call, answer, fetch };
}

export async function startSearch(...ids) {
  const pharmacies = await openPharmacies();
  const search = new PrivateSearch({ fetch: pharmacies.fetch });
  for (const id of ids) search.add(id);
  return { search, pharmacies };
}

/** Seal, ask the given pharmacies, open. Returns what the agents would get. */
export async function searchAt({ search, pharmacies }, shops = PHARMACIES.map((p) => p.id)) {
  search.beginMessage();
  const { sly_data: { sealed_searches: searches } } = await search.seal();
  const slyData = {};
  for (const id of shops) {
    search.noteAsked(id, ["sealed_searches"]);
    slyData[`sealed_answer_${id}`] = await pharmacies.answer(id, searches);
  }
  const opened = await search.open(slyData);
  search.endMessage(undefined);
  return opened;
}

