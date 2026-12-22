// Serve one pharmacy locally: /api/ from its server, everything else from the official
// serve_site.mjs, so the public files get exactly the headers the skill asks for.
// Usage: node scripts/serve_pharmacy.mjs <site folder> <stock.js> --port 8081 --open-as localhost
import http from "node:http";
import { join, resolve } from "node:path";
import { Readable } from "node:stream";
import { pathToFileURL } from "node:url";
import { parseArgs } from "node:util";
import { Worker } from "node:worker_threads";
import { PharmacyServer } from "../kit/pharmacy-server.js";
import { SKILL } from "./lib.mjs";

const { values, positionals: [folder, stockFile] } = parseArgs({
  allowPositionals: true,
  options: { port: { type: "string" }, "open-as": { type: "string", default: "localhost" } },
});
const { SHOP, STOCK } = await import(pathToFileURL(resolve(stockFile)));
const memory = new Map(); // a restart forgets the reservations and makes a new key
const storage = { get: async (key) => structuredClone(memory.get(key)), put: async (key, value) => void memory.set(key, structuredClone(value)), delete: async (key) => memory.delete(key) };
const pharmacy = new PharmacyServer({ shop: SHOP, stock: STOCK, storage });

/** Start the official server on a free port, in a thread that ends with this process. */
function startFiles() {
  return new Promise((ready, fail) => {
    const thread = new Worker(join(SKILL, "scripts/serve_site.mjs"), { argv: [folder, "--port", "0"], stdout: true });
    let printed = "";
    thread.stdout.on("data", (chunk) => {
      printed += chunk;
      const port = /Open http:\/\/127\.0\.0\.1:(\d+)\//.exec(printed)?.[1];
      if (port) ready(Number(port));
    });
    thread.on("error", fail);
    thread.on("exit", () => fail(new Error(`Cannot serve ${folder}.`)));
  });
}
const filesPort = await startFiles();

async function api(req, res) {
  const request = new Request(new URL(req.url, `http://${req.headers.host}`), {
    method: req.method,
    headers: Object.entries(req.headers).filter(([, value]) => typeof value === "string"),
    ...(req.method === "GET" || req.method === "HEAD" ? {} : { body: Readable.toWeb(req), duplex: "half" }),
  });
  const response = await pharmacy.handle(request, req.socket.remoteAddress);
  res.writeHead(response.status, Object.fromEntries(response.headers));
  res.end(await response.text());
}

function files(req, res) {
  const { method, url: path, headers } = req;
  const upstream = http.request({ host: "127.0.0.1", port: filesPort, method, path, headers }, (from) => {
    res.writeHead(from.statusCode, from.headers);
    from.pipe(res);
  });
  upstream.on("error", () => (res.headersSent ? res.destroy() : res.writeHead(502).end("Bad gateway")));
  req.pipe(upstream);
}

const server = http.createServer((req, res) => {
  if (!/^\/api\//.test(req.url)) return files(req, res);
  api(req, res).catch((error) => {
    console.error(error.message);
    if (!res.headersSent) res.writeHead(500, { "Content-Type": "application/json" });
    res.end(JSON.stringify({ ok: false, reason: "Server error." }));
  });
});
server.on("error", (error) => {
  console.error(error.message);
  process.exit(2);
});
server.listen(Number(values.port), "127.0.0.1", () => console.log(`Open http://${values["open-as"]}:${server.address().port}/`));
