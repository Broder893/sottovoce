// Build every site: copy the shared files in, then make .network.json and the discovery files
// from its .hocon. --check writes nothing. Name networks to build only those:
//   node scripts/build.mjs old_mill
import { existsSync } from "node:fs";
import { join } from "node:path";
import { allSites, loadSites, ROOT, runNode, SKILL } from "./lib.mjs";
import { syncKit } from "./sync_kit.mjs";

const check = process.argv.includes("--check");
const demo = process.argv.includes("--demo");
const only = process.argv.slice(2).filter((a) => !a.startsWith("--"));
const wanted = (s) => only.length === 0 || only.includes(s.network);
let failed = false;

if (!demo) {
  for (const s of allSites().filter(wanted)) {
    if (!existsSync(join(ROOT, s.folder, "index.html"))) continue; // not started yet
    const stale = await syncKit(s, { check });
    if (stale.length === 0) continue;
    console.log(`${s.name}: ${stale.length} shared files ${check ? "are out of date. Run: npm run build" : "updated"}`);
    if (check) failed = true;
  }
}
for (const s of loadSites(wanted)) {
  console.log(`\n== build: ${s.name}`);
  const args = [join(SKILL, "scripts/build_network.mjs"), `${s.folder}/${s.network}.hocon`, "--manifest", `${s.folder}/agent-manifest.json`];
  if (check) args.push("--check");
  if ((await runNode(args)) !== 0) failed = true;
}
process.exit(failed ? 1 : 0);
