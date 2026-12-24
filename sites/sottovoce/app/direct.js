// The same sealed search and reservation without the assistant: no AI and no agent takes part, the
// page asks the pharmacies' own code itself. It is for a visitor without an AI key, or when the
// assistant could not load. The search is also for a message that the assistant did not finish. The runtime's bridge carries the sealed values, as it does for agents.
import { findPharmacy, PHARMACIES } from "./pharmacies.js";
import { search } from "./search.js";

const ACTIONS = { sealed_searches: "answer_sealed_search", sealed_reservation: "reserve_sealed_item" };
// Loaded now, so a click can open a window at once, and not as an import, which would stop the
// whole page if the runtime is missing.
const transport = import("../runtime/action-transport.js").catch(() => null);
const NOT_STARTED = /not exposed to this caller|requires its own confirmation window|^Invalid /; // the pharmacy's bridge refused
const SILENT_AFTER = 20_000;
let busy = false;
export const isAsking = () => busy;

/** One message without the agents. `ask` returns the sly_data that came back. */
async function message(ask) {
  if (busy) return "The pharmacies are still being asked.";
  if (search.list.length === 0) return "Pick a medicine first.";
  busy = true;
  search.beginMessage({ direct: true });
  const outcome = { slyData: {}, reason: "" };
  try {
    if (!(await transport)) throw new Error("This page could not load what it needs to ask. Reload it, or phone the pharmacies.");
    await ask(outcome);
  } catch (error) {
    outcome.reason ||= error.message;
  } finally {
    search.endMessage(outcome.slyData);
    busy = false;
  }
  return outcome.reason;
}

/** Hand one sealed value to a pharmacy's action, and keep the page's records as follow.js does. */
async function hand(id, key, slyData, client) {
  search.noteAsked(id, [key]);
  try {
    const result = await client.request("execute", { name: ACTIONS[key], args: {}, requestId: crypto.randomUUID(), slyData });
    search.noteWritten(id, Object.keys(result.sly_data ?? {}));
    return result;
  } finally {
    search.noteReceived(id, key);
  }
}

const bridgeOf = async (id) => new (await transport).ActionBridgeClient(`${findPharmacy(id).origin}/bridge/action-bridge.html`, findPharmacy(id).name);

/** Ask every pharmacy at once. Returns what went wrong, or "". */
export const searchWithoutAi = () => message(async (outcome) => {
  const sealed = await search.seal();
  if (!sealed.ok) return void (outcome.reason = sealed.reason);
  await Promise.all(PHARMACIES.map(async ({ id }) => {
    const client = await bridgeOf(id);
    const timer = setTimeout(() => client.dispose(), SILENT_AFTER);
    search.noteAsked(id);
    try {
      await client.connect();
      Object.assign(outcome.slyData, (await hand(id, "sealed_searches", sealed.sly_data, client)).sly_data);
    } catch (error) {
      console.warn(`${id} did not answer`, error); // its row says so
    } finally {
      clearTimeout(timer);
      client.dispose();
    }
  }));
  await search.open(outcome.slyData);
});

/** Reserve in the pharmacy's own window. Call it in a click, or the browser blocks the window. */
export const reserveWithoutAi = (pharmacy, item) => message(async (outcome) => {
  const sealed = await search.reserve({ pharmacy, item });
  if (!sealed.ok) return void (outcome.reason = sealed.reason);
  const { name } = findPharmacy(pharmacy);
  const client = await bridgeOf(pharmacy);
  let watch;
  // Only for a visit without a key: no agent can need this prompt then, and saving a key reloads the page.
  (await transport).setActionWindowPrompt(async ({ url }) => {
    const opened = window.open(url, "_blank", "popup,width=700,height=650");
    if (!opened) throw new Error("Your browser blocked the pharmacy's window. Allow pop-ups for this page, then press Reserve again.");
    watch = setInterval(() => opened.closed && !client.port && client.dispose(), 500); // closed before it loaded
    return opened;
  });
  try {
    await client.connect(true);
  } catch (error) {
    throw error.message.startsWith("Your browser") ? error : new Error(`${name}'s window did not open. Nothing was reserved.`);
  } finally {
    clearInterval(watch);
  }
  try {
    const result = await hand(pharmacy, "sealed_reservation", sealed.sly_data, client);
    search.noteWindow(pharmacy, result.ok);
    outcome.slyData = result.sly_data ?? {};
    // Its words are for an assistant, which would tell the visitor.
    if (!result.ok) outcome.reason = /^The visitor did not/.test(result.reason) ? "You did not confirm, so nothing was reserved." : result.reason;
  } catch (error) {
    // The window that could not check the letter says nothing new. Any other end is unknown.
    if (/^We could not check/.test(error.message)) throw error;
    search.noteWindow(pharmacy, !NOT_STARTED.test(error.message));
    if (NOT_STARTED.test(error.message)) throw new Error(`${name} did not accept the request. Nothing was reserved.`);
  } finally {
    client.dispose();
  }
});
