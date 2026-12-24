// First-time setup, run by you on your computer: npm run setup
// 1. downloads the official kit and skill  2. starts a git repository if there is none  3. runs doctor
import { execFileSync } from "node:child_process";
import { existsSync } from "node:fs";
import { join } from "node:path";
import { KIT, ROOT, runNode, SKILL } from "./lib.mjs";

const kitReady = existsSync(join(KIT, "conformance/check_site.mjs")) && existsSync(join(SKILL, "SKILL.md"));
if (!kitReady && (await runNode(["scripts/kit_update.mjs"])) !== 0) process.exit(1);

if (!existsSync(join(ROOT, ".git"))) {
  try {
    const git = (...args) => execFileSync("git", args, { cwd: ROOT, stdio: "pipe" });
    git("init", "-b", "main");
    git("add", "-A");
    git("commit", "-m", "Set up the Sottovoce workspace");
    console.log("Git repository started, first commit made.");
  } catch (error) {
    console.log(`Git step not finished: ${String(error.stderr || error.message).trim().split("\n")[0]}`);
  }
}
console.log("");
process.exit(await runNode(["scripts/doctor.mjs"]));
