// Build each site's .network.json and discovery files from its .hocon. --check writes nothing.
import { join } from "node:path";
import { loadSites, runNode, SKILL } from "./lib.mjs";

let failed = false;
for (const s of loadSites()) {
  console.log(`\n== build: ${s.name}`);
  const args = [join(SKILL, "scripts/build_network.mjs"), `${s.folder}/${s.network}.hocon`, "--manifest", `${s.folder}/agent-manifest.json`];
  if (process.argv.includes("--check")) args.push("--check");
  if ((await runNode(args)) !== 0) failed = true;
}
process.exit(failed ? 1 : 0);
