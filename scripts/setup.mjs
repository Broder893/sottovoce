// First-time setup, run by you on your computer: npm run setup
// 1. copies claude-config/ into .claude/ (settings and commands), never over an existing file
// 2. downloads the official kit and skill  3. starts a git repository  4. runs doctor
import { execFileSync } from "node:child_process";
import { cpSync, existsSync } from "node:fs";
import { join } from "node:path";
import { KIT, ROOT, runNode, SKILL } from "./lib.mjs";

cpSync(join(ROOT, "claude-config"), join(ROOT, ".claude"), { recursive: true, force: false });
console.log("Claude Code settings and commands are in .claude/");

const kitReady = existsSync(join(KIT, "conformance/check_site.mjs")) && existsSync(join(SKILL, "SKILL.md"));
if (!kitReady && (await runNode(["scripts/kit_update.mjs"])) !== 0) process.exit(1);

if (!existsSync(join(ROOT, ".git"))) {
  try {
    const git = (...args) => execFileSync("git", args, { cwd: ROOT, stdio: "pipe" });
    git("init", "-b", "main");
    git("add", "-A");
    git("commit", "-m", "Set up the ScrimLink workspace");
    console.log("Git repository started, first commit made.");
  } catch (error) {
    console.log(`Git step not finished: ${String(error.stderr || error.message).trim().split("\n")[0]}`);
  }
}
console.log("");
process.exit(await runNode(["scripts/doctor.mjs"]));
