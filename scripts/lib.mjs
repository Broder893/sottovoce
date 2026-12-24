// Shared helpers: paths, the site list, child processes and local servers.
import { spawn } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

export const ROOT = dirname(dirname(fileURLToPath(import.meta.url)));
export const SKILL = join(ROOT, ".claude/skills/agentify-website");
export const KIT = join(ROOT, "vendor/agentic-web");

/** Every site in sites.json, built or not. --demo picks the official examples. */
export function allSites() {
  const all = JSON.parse(readFileSync(join(ROOT, "sites.json"), "utf8"));
  return process.argv.includes("--demo") ? all.demo : all.sites;
}

/** The sites to work on, narrowed by `wanted`. Stops when one is not built yet. */
export function loadSites(wanted = () => true) {
  const demo = process.argv.includes("--demo");
  const sites = allSites().filter(wanted);
  const missing = sites.filter((s) => !existsSync(join(ROOT, s.folder, "agent-manifest.json")));
  if (missing.length > 0) {
    console.error("Not built yet (no agent-manifest.json):");
    for (const s of missing) console.error(`  ${s.folder}`);
    console.error(demo ? "Run: npm run kit:update" : "No site is ready to serve. To see the official example instead: npm run demo");
    process.exit(1);
  }
  return sites;
}

export const localOrigin = (s) => `http://${s.host}:${s.port}`;
export function onlineOrigin(s) {
  const { account } = JSON.parse(readFileSync(join(ROOT, "sites.json"), "utf8"));
  if (!account) {
    console.error('Write your workers.dev name in sites.json, as "account". See docs/DEPLOY.md.');
    process.exit(1);
  }
  if (!/^[a-z0-9]([a-z0-9-]*[a-z0-9])?$/.test(account)) {
    console.error(`"account" in sites.json must be only your workers.dev name, in small letters, such as marlhaven. It is "${account}".`);
    process.exit(1);
  }
  return `https://${s.worker}.${account}.workers.dev`;
}
/** Where a site is: on this computer, or with --online at its public address. */
export const originOf = process.argv.includes("--online") ? onlineOrigin : localOrigin;
export const networkUrl = (s) => `${originOf(s)}/${s.network}`;

/** Run node with these arguments, showing its output. Resolves to the exit code. */
export function runNode(args, options = {}) {
  return new Promise((resolve) => {
    const child = spawn(process.execPath, args, { cwd: ROOT, stdio: "inherit", ...options });
    child.on("close", (code) => resolve(code ?? 1));
  });
}

/** Start one server per site and wait until each answers. Returns a stop function. */
export async function startServers(sites, { quiet = false } = {}) {
  const children = [];
  const stop = () => children.forEach((c) => c.kill());
  for (const s of sites) {
    const server = s.stock
      ? [join(ROOT, "scripts/serve_pharmacy.mjs"), join(ROOT, s.folder), join(ROOT, s.stock)]
      : [join(SKILL, "scripts/serve_site.mjs"), join(ROOT, s.folder)];
    const child = spawn(
      process.execPath,
      [...server, "--port", String(s.port), "--open-as", s.host],
      { cwd: ROOT, stdio: ["ignore", quiet ? "ignore" : "inherit", "inherit"] },
    );
    children.push(child);
    if (!(await answers(child, s))) {
      stop();
      throw new Error(`${s.name} did not start on port ${s.port}. Is the port already in use?`);
    }
  }
  return { children, stop };
}

/** Poll the site's manifest until its own server answers, for up to 10 seconds. */
async function answers(child, site) {
  for (let i = 0; i < 50; i += 1) {
    await new Promise((r) => setTimeout(r, 200));
    if (child.exitCode !== null) return false;
    try {
      if ((await fetch(`http://127.0.0.1:${site.port}/agent-manifest.json`)).ok) return true;
    } catch {
      // Not listening yet.
    }
  }
  return false;
}
