// What the assistant can do on this pharmacy's own page: read the facts. Sealed searches and
// reservations come from other sites, through bridge/bridge-actions.js.
import { infoAction } from "./pharmacy.js";

export const registerActions = (actions) => void actions.register(infoAction());
