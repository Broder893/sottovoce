// The examples run, and what they print is what happened.
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import test from "node:test";
import { fileURLToPath } from "node:url";

test("private-question: the service reads no topic, and the person learns the right answers", () => {
  const file = fileURLToPath(new URL("../examples/private-question.mjs", import.meta.url));
  const { status, stdout, stderr } = spawnSync(process.execPath, [file], { encoding: "utf8" });
  assert.equal(status, 0, stderr);
  assert.match(stdout, /Topics named in the request: none/);
  assert.match(stdout, /leaving-a-violent-home: offered/);
  assert.match(stdout, /immigration-status: not offered/);
  assert.match(stdout, /WHAT THIS DOES NOT PROTECT/);
  // It shows the kit's sealed search and nothing else.
  assert.deepEqual([...readFileSync(file, "utf8").matchAll(/ from "(.+)"/g)].map(([, from]) => from), ["../sealed-search.js"]);
});
