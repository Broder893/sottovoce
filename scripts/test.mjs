// Run the kit's tests, then each site's. They use a scripted model: no key, no cost.
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { loadSites, ROOT, runNode } from "./lib.mjs";

const demo = process.argv.includes("--demo");
let failed = false;
const run = async (name, tests) => {
  console.log(`\n== test: ${name}`);
  if ((await runNode(["--test", tests])) !== 0) failed = true;
};

if (!demo) await run("kit", "kit/tests/*.test.mjs");
const isBuilt = (s) => existsSync(join(ROOT, s.folder, "agent-manifest.json"));
const sites = demo ? loadSites() : JSON.parse(readFileSync(join(ROOT, "sites.json"), "utf8")).sites;
for (const s of sites) {
  if (isBuilt(s)) await run(s.name, `${s.folder}/tests/*.test.mjs`);
  else console.log(`\n== not built yet: ${s.name}`);
}
process.exit(failed ? 1 : 0);
