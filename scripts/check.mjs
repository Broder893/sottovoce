// Everything the judges' first stage looks at, on this machine: build, tests, calls in
// both directions, then the official conformance check with headless Chrome.
// --online checks the published sites instead of this computer's.
import { join } from "node:path";
import { KIT, loadSites, networkUrl, originOf, runNode, SKILL, startServers } from "./lib.mjs";

const sites = loadSites();
const online = process.argv.includes("--online");
const demo = process.argv.includes("--demo") ? ["--demo"] : [];
// Without a CONFORMANCE_* key, or with --scripted, a scripted model answers: free and offline.
const hasKey = Object.keys(process.env).some((k) => /^CONFORMANCE_.+_API_KEY$/.test(k) && process.env[k]);
const scripted = !hasKey || process.argv.includes("--scripted") ? ["--scripted-only"] : [];
const results = [];
const step = async (name, args) => {
  console.log(`\n=== ${name}`);
  results.push([name, await runNode(args)]);
};

await step("build is up to date", ["scripts/build.mjs", "--check", ...demo]);
await step("tests", ["scripts/test.mjs", ...demo]);
let servers;
try {
  if (!online) servers = await startServers(sites, { quiet: true });
  for (const caller of sites) {
    for (const partner of sites) {
      if (caller === partner) continue;
      await step(`${caller.name} can call ${partner.name}`,
        [join(SKILL, "scripts/check_partner.mjs"), networkUrl(partner), "--origin", originOf(caller)]);
    }
  }
  for (const s of sites) {
    await step(`conformance: ${s.name}`, [join(KIT, "conformance/check_site.mjs"), `${originOf(s)}/`, ...(online ? [] : ["--local-site"]), ...scripted]);
  }
} catch (error) {
  console.error(error.message);
  results.push(["local servers", 1]);
} finally {
  servers?.stop();
}

console.log(`\n=== Summary${scripted.length > 0 ? " (scripted model: no real model was called)" : ""}`);
for (const [name, code] of results) console.log(`${code === 0 ? "PASS" : "FAIL"}  ${name}`);
process.exit(results.some(([, code]) => code !== 0) ? 1 : 0);
