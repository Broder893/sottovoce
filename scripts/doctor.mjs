// Check that this computer has what the project needs.
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { KIT, ROOT, SKILL } from "./lib.mjs";

const chromes = [
  process.env.CHROME,
  "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
  "/Applications/Chromium.app/Contents/MacOS/Chromium",
  `${process.env.HOME}/Applications/Google Chrome.app/Contents/MacOS/Google Chrome`,
  "/usr/bin/google-chrome",
];
const version = join(ROOT, "vendor/KIT_VERSION");
const checks = [
  ["Node.js 22+", Number(process.versions.node.split(".")[0]) >= 22, `found ${process.version}; install it from nodejs.org`],
  ["agentify-website skill", existsSync(join(SKILL, "SKILL.md")), "run: npm run kit:update"],
  ["official kit in vendor/", existsSync(join(KIT, "conformance/check_site.mjs")), "run: npm run kit:update"],
  ["Google Chrome (for npm run check)", chromes.some((p) => p && existsSync(p)), "install Chrome, or set CHROME=<path>"],
];
let ok = true;
for (const [name, pass, fix] of checks) {
  console.log(`${pass ? "OK  " : "MISS"}  ${name}${pass ? "" : ` -> ${fix}`}`);
  ok &&= pass;
}
if (existsSync(version)) console.log(`\nKit commit: ${readFileSync(version, "utf8").trim()}`);
process.exit(ok ? 0 : 1);
