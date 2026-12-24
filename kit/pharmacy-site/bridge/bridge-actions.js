// What other sites' assistants can do here, through the action bridge. The two sealed actions get
// and return their values as sly_data, which no model reads.
import { openState, visitTimes } from "../hours.js";
import { infoAction } from "../pharmacy.js";
import { SHOP } from "../shop.js";
import { post } from "./api.js";
import { reserveAction } from "./reserve-window.js";

const ANYONE = { availability: "bridge", callerOrigins: ["*"] };

const answerAction = () => ({
  name: "answer_sealed_search",
  description: "Answer the sealed search that came with this request. The search and the answer travel privately: nobody here can read what was searched or found, so ask nothing and guess nothing. Takes no input and changes nothing. Call it at once when another site asks you to answer a sealed search. Returns only whether the sealed answer is on its way.",
  effect: "read",
  ...ANYONE,
  slyData: { reads: ["sealed_searches"], writes: [`sealed_answer_${SHOP.shop}`] },
  inputSchema: { type: "object", properties: {}, additionalProperties: false },
  execute: answerSearch,
});

async function answerSearch(args, { slyData }) {
  const search = slyData?.sealed_searches?.[SHOP.shop];
  if (!search) return { ok: false, reason: "No sealed search for this pharmacy came with the request." };
  try {
    const answer = await post("/api/answer", search);
    const now = Date.now();
    return {
      ok: true,
      note: "The sealed answer is on its way to the visitor's page. Only that page can open it.",
      sly_data: { [`sealed_answer_${SHOP.shop}`]: { ...answer, hours: openState(now, SHOP).text, times: visitTimes(now, SHOP) } },
    };
  } catch ({ message }) {
    return { ok: false, reason: message };
  }
}

export function registerActions(actions) {
  actions.register(infoAction(ANYONE));
  actions.register(answerAction());
  actions.register(reserveAction());
}
