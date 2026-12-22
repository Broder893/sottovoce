// Run a pharmacy on Cloudflare: static files from the ASSETS binding, /api/ from one Durable
// Object (binding COUNTER), whose storage keeps the key pair, the reservations and, for 10
// minutes, how often each visitor asked.
import { PharmacyServer } from "./pharmacy-server.js";

/** Make the Durable Object class for one pharmacy. */
export const counterFor = (shop, stock) =>
  class Counter {
    constructor(ctx) {
      this.server = new PharmacyServer({ shop, stock, storage: ctx.storage });
    }

    fetch(request) {
      return this.server.handle(request, request.headers.get("CF-Connecting-IP") ?? "unknown");
    }

    alarm() {
      return this.server.forgetVisitors();
    }
  };

export const worker = {
  fetch(request, env) {
    if (!new URL(request.url).pathname.startsWith("/api/")) return env.ASSETS.fetch(request);
    return env.COUNTER.get(env.COUNTER.idFromName("counter")).fetch(request);
  },
};
