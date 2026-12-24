// Follows the runtime's trace: who asks the model, which pharmacy is contacted, what it hands
// back, and when a message ends.
import { replaceNames } from "./names.js";
import { clearNews, offerAfterFailure, showAfterFailure } from "./panel.js";
import { findPharmacy, pharmacyAt } from "./pharmacies.js";
import { search } from "./search.js";

// The pharmacies' two tools that read something sealed, and what each one reads.
const SEALED = { website_answer_sealed_search: "sealed_searches", website_reserve_sealed_item: "sealed_reservation" };
// How a tool's result starts, after its ids, when it never got the sealed value: its frame or
// window did not open or did not load.
const NOT_RECEIVED = /^Error from tool|"error":"Action (bridge unavailable|bridge closed\.|window cancelled|was cancelled)/;
// The pharmacy's window could not read the letter, so it says nothing new (reserve-window.js).
const NOT_CHECKED = '"error":"We could not check';

/**
 * The visitor's time in a pharmacy's window is not the agents'.
 *
 * The runtime stops a message after 90 seconds and pauses that clock while a consent card is
 * open (Engine.askVisitor). It does not pause it while the visitor reads the window, where a slow
 * reader would confirm and then lose the code. This does. The message's composition, which holds
 * the deadline, only shows up as the second argument of requestConsent, so the check on whom a
 * message may contact is here too.
 *
 * The runtime also drops an action after 3 minutes, counted from before the visitor opens the
 * window, which counts its own time. 5 minutes, the most the runtime takes, leaves room for both.
 */
function visitorTime(engine) {
  const ask = engine.requestConsent.bind(engine);
  let composition;
  let [windows, since] = [0, 0];
  engine.requestConsent = async (info, current) => {
    composition = current;
    // Only a pharmacy the page knows, and while a reservation is sealed only the one it is for.
    const pharmacy = pharmacyAt(info.peerOrigin);
    if (!pharmacy || !search.mayContact(pharmacy.id)) return "decline";
    const decision = await ask({ ...info, est: null }, current); // a guess in tokens, too low, that means nothing to a patient
    if (windows) composition.clock.pause(); // a card for a second pharmacy just started the clock again
    return decision;
  };
  return {
    starts() {
      for (const action of engine.actions.entries.values()) if (action.name === "reserve_sealed_item") action.timeoutMs = 300_000;
      if (windows++) return;
      since = Date.now();
      composition.clock.pause();
    },
    ends() {
      if (--windows) return;
      composition.deadline += Date.now() - since;
      composition.clock.resume();
    },
  };
}

/**
 * One message at a time. The runtime checks the model with the AI provider before it sends, and
 * until that ends it takes a second message too. Two at once would share one sealed list, and the
 * code of a reservation could get lost. chat.js stops the second press; this is the last word.
 */
function oneAtATime(engine) {
  const [stream, run] = [engine.streamTurn.bind(engine), engine.runTurn.bind(engine)];
  let running = false;
  engine.streamTurn = (...args) => {
    if (running) throw new Error("The assistant is still working on the last message.");
    running = true;
    return stream(...args);
  };
  engine.runTurn = async (...args) => {
    try {
      return await run(...args);
    } finally {
      running = false;
    }
  };
}

/**
 * What each pharmacy's agent handed back in this message, sealed. The runtime passes it to the
 * agents, but when they run out of time it is dropped, though the pharmacies had answered.
 * Only a pharmacy's own answer is kept. Returns the answers, and empties them when asked.
 */
function keepAnswers(engine) {
  const resolve = engine.resolveRemote.bind(engine);
  let answers = {};
  engine.resolveRemote = async (ref, ...rest) => {
    const session = await resolve(ref, ...rest);
    const pharmacy = pharmacyAt(new URL(session.base).host);
    if (!pharmacy) return session;
    const [key, mine] = [`sealed_answer_${pharmacy.id}`, answers];
    return Object.create(session, { invoke: { value: async (...args) => {
      const back = await session.invoke(...args);
      if (back.slyData?.[key]) mine[key] = back.slyData[key];
      return back;
    } } });
  };
  return { all: () => answers, clear: () => (answers = {}) };
}

export function follow(engine, trace, log) {
  oneAtATime(engine);
  const answers = keepAnswers(engine);
  const visitor = visitorTime(engine);
  const asked = (event, start) => {
    const pharmacy = pharmacyAt(event.peerOrigin);
    if (start && pharmacy) search.noteAsked(pharmacy.id, Object.keys(event.requestPayload?.sly_data ?? {}));
  };
  const on = {
    run(event, start) {
      if (start) {
        clearNews();
        answers.clear();
        return search.beginMessage();
      }
      // If the model itself wrote a name, the barrier would stop every later message.
      for (const turn of engine.history) turn.content = replaceNames(turn.content, () => "[name removed]");
      const failed = event.status === "error";
      const unanswered = failed && search.unanswered;
      // Before the message ends, because its one-time secrets go with it.
      const opening = unanswered && Object.keys(answers.all()).length > 0 && search.open(answers.all());
      search.endMessage(engine.slyData, failed);
      if (opening) opening.then(showAfterFailure);
      else if (unanswered) offerAfterFailure();
    },
    model_call(event, start) {
      if (!start) return;
      const agent = trace.spans.get(event.parent);
      const pharmacy = findPharmacy(agent?.network);
      log.agent = pharmacy ? `${pharmacy.name}'s agent` : `Sottovoce's ${agent?.agent.replace("sottovoce_", "").replaceAll("_", " ") ?? "agent"}`;
    },
    remote_fetch: asked,
    remote_call: asked,
    sly_data_accepted(event) {
      const pharmacy = pharmacyAt(event.peerOrigin);
      if (pharmacy) search.noteWritten(pharmacy.id, event.keys);
    },
    tool({ tool, origin, resultPreview: result }, start) {
      const key = SEALED[tool];
      const pharmacy = key && pharmacyAt(origin);
      if (!pharmacy) return;
      const inWindow = key === "sealed_reservation";
      if (inWindow) start ? visitor.starts() : visitor.ends();
      if (start || NOT_RECEIVED.test(result) || !search.noteReceived(pharmacy.id, key)) return;
      if (inWindow && !result.includes(NOT_CHECKED)) search.noteWindow(pharmacy.id, !result.includes('"ok":false'));
    },
  };
  trace.addEventListener("event", ({ detail }) => detail.phase !== "update" && on[detail.kind]?.(detail, detail.phase === "start"));
}
