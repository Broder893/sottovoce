// Run each site's Node tests. They use a scripted model: no key, no cost.
import { loadSites, runNode } from "./lib.mjs";

let failed = false;
for (const s of loadSites()) {
  console.log(`\n== test: ${s.name}`);
  if ((await runNode(["--test", `${s.folder}/tests/*.test.mjs`])) !== 0) failed = true;
}
process.exit(failed ? 1 : 0);
