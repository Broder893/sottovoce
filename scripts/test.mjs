// Run the kit's tests, then each site's. They use a scripted model: no key, no cost.
// Sites hold only what is deployed, so their tests are in tests/. The pharmacies share theirs.
import { loadSites, runNode } from "./lib.mjs";

const demo = process.argv.includes("--demo");
let failed = false;
const run = async (name, tests, env) => {
  console.log(`\n== test: ${name}`);
  if ((await runNode(["--test", tests], { env: { ...process.env, ...env } })) !== 0) failed = true;
};

if (!demo) await run("kit", "kit/tests/*.test.mjs");
for (const s of loadSites()) {
  if (s.stock) await run(s.name, "tests/pharmacies/*.test.mjs", { PHARMACY: s.network });
  else await run(s.name, `${demo ? `${s.folder}/tests` : `tests/${s.network}`}/*.test.mjs`);
}
process.exit(failed ? 1 : 0);
