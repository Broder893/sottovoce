import { counterFor, worker } from "../../kit/pharmacy-worker.js";
import { SHOP, STOCK } from "./stock.js";

export const Counter = counterFor(SHOP, STOCK);
export default worker;
