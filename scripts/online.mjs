// Prepare the sites for Cloudflare Workers, in dist/. Nothing is published without --deploy.
//
//   npm run online              make dist/ with the public addresses, and check it
//   npm run online -- --try     the same with the local addresses, served by Cloudflare's own
//                               engine on this computer. No account needed
//   npm run online -- --deploy  make dist/, then publish every site. Needs `npx wrangler login`
//   npm run check -- --online   afterwards: the judges' check on the public addresses
//
// The public addresses are https://<worker>.<account>.workers.dev. Both parts are in sites.json.
import { spawn } from "node:child_process";
import { cpSync, existsSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { extname, join, posix } from "node:path";
import { allSites, localOrigin, onlineOrigin, ROOT, runNode, SKILL } from "./lib.mjs";

const WRANGLER = "wrangler@4.176.2";
const DIST = join(ROOT, "dist");
const TEXT = new Set([".html", ".js", ".json", ".hocon"]);
const PUBLIC = { "Access-Control-Allow-Origin": "*" }; // other sites' agents read these files
// An assistant opens a site's bridge again for every action. Without this, each time asks the server
// about every file. After publishing, a visitor may keep the old code for this long.
const KEEP = { "Cache-Control": "public, max-age=600" };
const CODE = new Set([".js", ".css", ".svg"]);
const deploy = process.argv.includes("--deploy");
const tryOut = process.argv.includes("--try");
const sites = allSites();
const addressOf = tryOut ? localOrigin : onlineOrigin;

/** Content-Security-Policy for a page. No script from elsewhere can run on any of them. */
const policy = (more) => Object.entries({
  "default-src": "'self'",
  "script-src": "'self'",
  "style-src": "'self' 'unsafe-inline'", // the chat styles its messages in place
  "img-src": "'self' data:",
  "object-src": "'none'",
  "base-uri": "'none'",
  "form-action": "'self'",
  ...more,
}).map(([name, value]) => `${name} ${value}`).join("; ");

/** The scripts a script imports, itself included, as paths from the site's root. */
function scriptsFrom(root, path, found = new Set()) {
  if (found.has(path)) return found;
  found.add(path);
  for (const [, next] of readFileSync(join(root, path), "utf8").matchAll(/^(?:import|export)\b[^"';=(]*["'](\.[^"']+\.js)["']/gm)) {
    scriptsFrom(root, posix.join(posix.dirname(path), next), found);
  }
  return found;
}

/** Links that ask the browser for all these scripts at once. Otherwise each would wait for the one
 *  that imports it, which on a slow connection takes many seconds. */
function preload(root, entries) {
  const scripts = new Set();
  for (const path of entries) if (existsSync(join(root, path))) scriptsFrom(root, path, scripts);
  return [...scripts].map((path) => `</${path}>; rel=modulepreload`);
}

/** Every header, by path. The first four kinds are what the agentify-website skill asks of a host. */
function headersFor(site) {
  const root = join(ROOT, site.folder);
  const files = readdirSync(root, { withFileTypes: true });
  const partners = site.stock ? [] : sites.filter((s) => s.stock).map(addressOf);
  const html = readFileSync(join(root, "index.html"), "utf8");
  const page = {
    // The page's own scripts, then the assistant they load, whose engine is the largest file.
    Link: preload(root, [...[...html.matchAll(/<script[^>]* src="([^"]+)"/g)].map(([, src]) => posix.normalize(src)), "runtime/index.js", "runtime/generated/agent-runner.bundle.js"]),
    "Content-Security-Policy": policy({
      // The visitor chooses the AI provider, which may also run on their own computer.
      "connect-src": "'self' https: http://localhost:* http://127.0.0.1:*",
      "frame-src": ["'self'", ...partners].join(" "),
      "frame-ancestors": "'none'", // so no other site can trick a visitor into pressing Allow
    }),
  };
  return {
    "/*": {
      "X-Content-Type-Options": "nosniff",
      "Referrer-Policy": "strict-origin-when-cross-origin",
      // On workers.dev the four sites are one "site" to a browser. This asks it to run each in its
      // own process, so a pharmacy's frame cannot freeze the patient's page.
      "Origin-Agent-Cluster": "?1",
    },
    ...Object.fromEntries(["agent-manifest.json", `${site.network}.network.json`, "links.json", "agent-mcp.json", ".well-known/*"].map((path) => [`/${path}`, PUBLIC])),
    // The bridge's folder has its own entry below. Pages and the files other sites read are always asked for.
    ...Object.fromEntries(files.filter((f) => f.isDirectory() ? !["bridge", ".well-known"].includes(f.name) : CODE.has(extname(f.name))).map((f) => [f.isDirectory() ? `/${f.name}/*` : `/${f.name}`, KEEP])),
    "/runtime/sandbox-worker.js": { "Content-Security-Policy": "default-src 'none'; script-src blob:; connect-src 'none'; worker-src 'none'" },
    // Other sites load the bridge in a frame, so it has no frame-ancestors.
    "/bridge/*": { "Content-Security-Policy": policy({ "connect-src": "'self'" }), ...KEEP },
    "/bridge/action-bridge.html": {
      // A calling site gives the bridge 10 seconds in all.
      Link: ["</bridge/agent-manifest.json>; rel=preload; as=fetch; crossorigin", ...preload(root, ["runtime/action-bridge.js", "bridge/bridge-actions.js"])],
    },
    "/": page,
    "/index.html": page,
  };
}

/** The Worker's settings. Pharmacies have a server and storage; Sottovoce is only files. */
function settingsFor(site) {
  return {
    name: site.worker,
    compatibility_date: "2026-12-01",
    workers_dev: true,
    preview_urls: false,
    observability: { enabled: false }, // keep no log of who asked
    assets: { directory: "site", html_handling: "none", ...(site.stock && { binding: "ASSETS", run_worker_first: ["/api/*"] }) },
    ...(site.stock && {
      main: `../../servers/${site.network}/worker.js`,
      durable_objects: { bindings: [{ name: "COUNTER", class_name: "Counter" }] },
      migrations: [{ tag: "v1", new_sqlite_classes: ["Counter"] }],
    }),
  };
}

/** Copy one site into dist/ with the right addresses. Returns the files that still name this computer. */
function prepare(site) {
  const folder = join(DIST, site.network);
  const target = join(folder, "site");
  cpSync(join(ROOT, site.folder), target, { recursive: true });
  const left = [];
  for (const file of readdirSync(target, { recursive: true, withFileTypes: true })) {
    const path = join(file.parentPath, file.name);
    if (!file.isFile() || !TEXT.has(extname(path)) || path.startsWith(join(target, "runtime"))) continue;
    const before = readFileSync(path, "utf8");
    const after = sites.reduce((text, s) => text.replaceAll(localOrigin(s), addressOf(s)), before);
    if (after !== before) writeFileSync(path, after);
    if (!tryOut && /localhost|127\.0\.0\.1/.test(after)) left.push(path.slice(ROOT.length + 1));
  }
  const headers = Object.entries(headersFor(site)).map(([path, all]) => [path, ...Object.entries(all).flatMap(([name, value]) => [value].flat().map((one) => `  ${name}: ${one}`))].join("\n"));
  writeFileSync(join(target, "_headers"), `${headers.join("\n")}\n`);
  writeFileSync(join(target, "_redirects"), "/ /index.html 200\n"); // html_handling "none" keeps bridge/action-bridge.html where callers look for it
  writeFileSync(join(folder, "wrangler.json"), `${JSON.stringify(settingsFor(site), null, 2)}\n`);
  return left;
}

const wrangler = (site, args, options = {}) =>
  spawn("npx", ["--yes", WRANGLER, ...args, "--config", join(DIST, site.network, "wrangler.json")], { cwd: ROOT, stdio: "inherit", env: { ...process.env, WRANGLER_SEND_METRICS: "false", WRANGLER_HIDE_BANNER: "true" }, ...options });
const ended = (child) => new Promise((resolve) => child.on("close", (code) => resolve(code ?? 1)));

if ((await runNode([join(ROOT, "scripts/build.mjs"), "--check"], { stdio: "ignore" })) !== 0) {
  console.error("The sites are not up to date. Run: npm run build");
  process.exit(1);
}
sites.forEach(addressOf); // stops on a wrong account name, before dist/ goes
rmSync(DIST, { recursive: true, force: true });
const left = sites.flatMap(prepare);
if (left.length > 0) {
  console.error(`These files still point to this computer:\n  ${left.join("\n  ")}`);
  process.exit(1);
}
for (const s of sites) {
  const folder = `dist/${s.network}/site`;
  const built = await runNode([join(SKILL, "scripts/build_network.mjs"), `${folder}/${s.network}.hocon`, "--manifest", `${folder}/agent-manifest.json`, "--check"], { stdio: ["ignore", "ignore", "inherit"] });
  if (built !== 0) process.exit(1);
  console.log(`${s.name}\n  ${addressOf(s)}/`);
}

if (tryOut) {
  const children = sites.map((s, i) => wrangler(s, ["dev", "--ip", "127.0.0.1", "--port", String(s.port), "--inspector-port", String(9400 + i), "--persist-to", join(DIST, s.network, "state")], { stdio: ["ignore", "ignore", "inherit"] }));
  const stop = () => children.forEach((c) => c.kill());
  for (const signal of ["SIGINT", "SIGTERM"]) process.on(signal, stop);
  console.log("\nStarting. Ctrl+C to stop.");
  await Promise.race(children.map(ended));
  stop();
} else if (deploy) {
  // Pharmacies first, so that Sottovoce never points to a site that is not there.
  for (const s of [...sites].sort((a, b) => Boolean(b.stock) - Boolean(a.stock))) {
    console.log(`\n== publish: ${s.name}`);
    if ((await ended(wrangler(s, ["deploy"]))) !== 0) process.exit(1);
  }
  console.log("\nPublished. Now run: npm run check -- --online");
} else {
  console.log("\nReady in dist/. Nothing was published.");
}
