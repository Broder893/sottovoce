// Download the official repository into vendor/ and refresh the Claude Code skill.
// Usage: npm run kit:update [-- <commit or branch>]   (default: main)
// It does not touch the runtime already copied into each site: see "Update an existing
// site" in the skill's references/bundle_and_hosting.md.
import { execFileSync } from "node:child_process";
import { cpSync, existsSync, mkdirSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { KIT, ROOT, SKILL } from "./lib.mjs";

const REPO = "cognizant-ai-labs/agentic-web";
const ref = process.argv[2] ?? "main";
const temp = mkdtempSync(join(tmpdir(), "agentic-web-"));
try {
  const response = await fetch(`https://codeload.github.com/${REPO}/tar.gz/${encodeURIComponent(ref)}`);
  if (!response.ok) throw new Error(`GitHub answered ${response.status} for "${ref}".`);
  const archive = join(temp, "kit.tar.gz");
  writeFileSync(archive, Buffer.from(await response.arrayBuffer()));
  execFileSync("tar", ["-xzf", archive, "-C", temp]);
  const folder = readdirSync(temp).find((n) => n.startsWith("agentic-web-"));
  const fresh = join(temp, folder);
  if (!existsSync(join(fresh, "skills/agentify-website/SKILL.md"))) {
    throw new Error(`The skill moved in the official repository, so nothing was replaced.`);
  }
  // A git archive carries its full commit id in the first header.
  const commit = execFileSync("sh", ["-c", 'gzip -dc "$1" | head -c 1024 | LC_ALL=C grep -aoE "[0-9a-f]{40}" | head -1', "sh", archive], { encoding: "utf8" }).trim();
  for (const [from, to] of [[fresh, KIT], [join(fresh, "skills/agentify-website"), SKILL]]) {
    rmSync(to, { recursive: true, force: true });
    mkdirSync(to, { recursive: true });
    cpSync(from, to, { recursive: true });
  }
  cpSync(join(fresh, "LICENSE"), join(SKILL, "LICENSE.txt"));
  writeFileSync(join(ROOT, "vendor/KIT_VERSION"), `${commit || ref}\n`);
  console.log(`Kit updated to ${commit || ref}. Run npm run check before you commit.`);
} catch (error) {
  console.error(`Not updated: ${error.message}`);
  process.exitCode = 1;
} finally {
  rmSync(temp, { recursive: true, force: true });
}
