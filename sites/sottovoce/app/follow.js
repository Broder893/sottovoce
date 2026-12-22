// Follows the runtime's trace: who asks the model, which pharmacy is contacted, what it hands
// back, and when a message ends.
import { replaceNames } from "./names.js";
import { warnLostCode } from "./panel.js";
import { findPharmacy, pharmacyAt } from "./pharmacies.js";
import { search } from "./search.js";

// What the reservation tool returns when nothing can be on hold: the pharmacy or the visitor
// said no, or its window never started. Anything else may have left a pack on hold.
const NOTHING_HELD = /"ok":false|action not started|no action was sent|Action bridge closed\."/;

/**
 * The runtime stops a message after 90 seconds and pauses that clock while a consent card is
 * open (Engine.askVisitor), because that time is the visitor's. It does not pause it while the
 * visitor reads the pharmacy's window, where a slow reader would confirm and then lose the
 * code. This clock does. The message's composition, which holds the deadline, only shows up as
 * the second argument of requestConsent.
 */
function visitorClock(engine) {
  const ask = engine.requestConsent.bind(engine);
  let composition;
  let openedAt;
  engine.requestConsent = (info, current) => {
    composition = current;
    return ask({ ...info, est: null }, current); // a guess in tokens, too low, that means nothing to a patient
  };
  return {
    pause() {
      openedAt = Date.now();
      composition.clock.pause();
    },
    resume() {
      composition.deadline += Date.now() - openedAt;
      composition.clock.resume();
    },
  };
}

export function follow(engine, trace, log) {
  const clock = visitorClock(engine);
  const on = {
    run(event, start) {
      if (start) return search.beginMessage();
      // If the model itself wrote a name, the barrier would stop every later message.
      for (const turn of engine.history) turn.content = replaceNames(turn.content, () => "[name removed]");
      const unsure = search.endMessage(engine.slyData.reservation, event.status === "error");
      if (unsure) warnLostCode(unsure);
    },
    model_call(event, start) {
      if (!start) return;
      const agent = trace.spans.get(event.parent);
      const pharmacy = findPharmacy(agent?.network);
      log.agent = pharmacy ? `${pharmacy.name}'s agent` : `Sottovoce's ${agent?.agent.replace("sottovoce_", "").replaceAll("_", " ") ?? "agent"}`;
    },
    remote_fetch(event, start) {
      const pharmacy = pharmacyAt(event.peerOrigin);
      if (start && pharmacy) search.noteAsked(pharmacy.id);
    },
    remote_call(event, start) {
      const pharmacy = pharmacyAt(event.peerOrigin);
      if (!pharmacy) return;
      if (start) search.noteAsked(pharmacy.id, Object.keys(event.requestPayload.sly_data ?? {}));
      else if (event.status === "error") search.noteFailed(pharmacy.id);
    },
    sly_data_accepted(event) {
      const pharmacy = pharmacyAt(event.peerOrigin);
      if (pharmacy) search.noteWritten(pharmacy.id, event.keys);
    },
    tool(event, start) {
      const pharmacy = event.tool === "website_reserve_sealed_item" && pharmacyAt(event.origin);
      if (!pharmacy) return;
      if (start) return clock.pause();
      clock.resume();
      search.noteWindow(pharmacy.id, !NOTHING_HELD.test(event.resultPreview));
    },
  };
  trace.addEventListener("event", ({ detail }) => detail.phase !== "update" && on[detail.kind]?.(detail, detail.phase === "start"));
}
