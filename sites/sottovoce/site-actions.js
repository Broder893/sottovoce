// The five actions the agents can call on this page. The logic is in app/search.js.
// agent-manifest.json loads this module, so it must keep this name and export.
import { PHARMACIES } from "./app/pharmacies.js";
import { MAX_ITEMS, search as pageSearch } from "./app/search.js";

const nothing = { type: "object", properties: {}, additionalProperties: false };

export function registerActions(actions, search = pageSearch) {
  actions.register({
    name: "get_search_status",
    description: "Read how many items are on the visitor's private list, the last results by item number, the reservations and each pharmacy's page link. Call it when the visitor asks about the list, earlier results or a link. Not needed before a search.",
    effect: "read",
    inputSchema: nothing,
    execute: () => search.status(),
  });
  actions.register({
    name: "seal_search",
    description: "Step 1 of a search. Seals the visitor's private list for the pharmacies. The sealed list travels with your calls to them, and you never see it. If ok is false, tell the visitor the reason and stop.",
    effect: "read",
    slyData: { writes: ["sealed_searches"] },
    inputSchema: nothing,
    execute: () => search.seal(),
  });
  actions.register({
    name: "open_answers",
    description: "Last step of a search, after the pharmacies replied. Opens their sealed answers and returns, for each pharmacy and item number, now (in stock now), tomorrow (can be ordered for tomorrow) or not_listed. openNow says whether that pharmacy is open now and when that changes. answered false means that pharmacy gave no answer.",
    effect: "read",
    slyData: { reads: PHARMACIES.map((p) => `sealed_answer_${p.id}`) },
    inputSchema: nothing,
    execute: (args, { slyData } = {}) => search.open(slyData),
  });
  actions.register({
    name: "plan_visit",
    description: "Last step of a search when a visit is asked for: use it in place of open_answers. Opens the sealed answers, if there are any, and works out where and when to collect the listed items, in as few stops as possible. Call it alone when the current list already has results. Use it whenever the visitor gives a day or a time, asks for one stop or asks where to go first. Times are on the pharmacies' clock. If ok is false, tell the visitor the reason, or search first when it says so.",
    effect: "read",
    slyData: { reads: PHARMACIES.map((p) => `sealed_answer_${p.id}`) },
    inputSchema: {
      type: "object",
      additionalProperties: false,
      properties: {
        day: { type: "string", enum: ["today", "tomorrow"], description: "The day of the visit. Today if the visitor does not say." },
        after: { type: "string", maxLength: 5, description: "The earliest arrival as HH:MM on a 24-hour clock, such as 18:00. Leave it out if not given." },
        before: { type: "string", maxLength: 5, description: "The latest time as HH:MM. Leave it out if not given." },
      },
    },
    execute: (args, { slyData } = {}) => search.openAndPlan(slyData, args),
  });
  actions.register({
    name: "seal_reservation",
    description: "Step 1 of a reservation. Seals one item for one pharmacy, which alone can open it. Reserves nothing yet: ask that pharmacy next. If ok is false, nothing was sealed and the reason says why.",
    effect: "read",
    slyData: { writes: ["sealed_reservation"] },
    inputSchema: {
      type: "object",
      additionalProperties: false,
      required: ["pharmacy", "item"],
      properties: {
        pharmacy: { type: "string", enum: PHARMACIES.map((p) => p.id), description: "The pharmacy the visitor chose." },
        item: { type: "integer", minimum: 1, maximum: MAX_ITEMS, description: "The item number the visitor gave." },
      },
    },
    execute: (args) => search.reserve(args),
  });
}
