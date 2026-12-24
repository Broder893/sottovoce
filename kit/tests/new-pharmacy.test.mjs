// Runs `npm run new-pharmacy` in a temporary copy of the repository, never in the real one.
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { cpSync, existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test, { after } from "node:test";
import { fileURLToPath, pathToFileURL } from "node:url";
import { CATALOGUE } from "../catalogue.js";
import { MAX_HOLDS, PharmacyServer } from "../pharmacy-server.js";
import { SHOP as OLD_MILL } from "../../sites/old_mill/shop.js";

const ROOT = fileURLToPath(new URL("../../", import.meta.url));
const COPY = mkdtempSync(join(tmpdir(), "new-pharmacy-"));
after(() => rmSync(COPY, { recursive: true }));
for (const path of ["kit", "scripts", "servers", "sites", "tests", ".claude/skills/agentify-website", "package.json", "sites.json"]) {
  cpSync(join(ROOT, path), join(COPY, path), { recursive: true });
}

// An id that nobody is likely to have added for real, because the copy has their pharmacies too.
const [ID, NAME] = ["zz_test_shop", "Zed & Zed's Test Shop"];
const DEMO = ["harbour_street", "old_mill", "lantern"];

// Tests started by a test must not report to it.
const { NODE_TEST_CONTEXT, ...env } = process.env;
const node = (args, more) => spawnSync(process.execPath, args, { cwd: COPY, encoding: "utf8", env: { ...env, ...more } });
const create = (...args) => node(["scripts/new-pharmacy.mjs", ...args]);
const read = (path) => readFileSync(join(COPY, path), "utf8");
const sites = () => JSON.parse(read("sites.json")).sites;
const files = (folder = "") => readdirSync(join(COPY, folder), { recursive: true, withFileTypes: true }).filter((f) => f.isFile()).map((f) => join(f.parentPath, f.name).slice(COPY.length + 1));
const everything = () => new Map(files().map((path) => [path, readFileSync(join(COPY, path), "base64")]));

const untouched = everything();
let printed;

test("a wrong or taken id, name or option is refused before anything is written", () => {
  const good = ["--name", NAME];
  for (const [args, reason] of [
    [[], /Give one id/], [[ID], /--name/], [["Zz", ...good], /cannot be an id/], [["zz__shop", ...good], /cannot be an id/],
    [["../zz", ...good], /cannot be an id/], [["zz1", ...good], /cannot be an id/], [["old_mill", ...good], /is taken/],
    [["sottovoce", ...good], /is taken/], [[ID, "--name", OLD_MILL.name], /Another site is called/],
    [[ID, "--name", 'Zed"'], /--name/], [[ID, "--name", "The Lithium Carbonate Shop"], /medicine's name/], [[ID, "--name", "Lithium Lane Pharmacy"], /medicine's name/],
    [[ID, ...good, "--phone", "(call)"], /--phone/], [[ID, ...good, "--colour", "#ffee00"], /dark enough/], [[ID, ...good, "--size", "3"], /--size/],
  ]) {
    const { status, stderr } = create(...args);
    assert.equal(status, 1, args.join(" "));
    assert.match(stderr, reason);
    assert.match(stderr, /Nothing was changed/);
  }
  assert.deepEqual(everything(), untouched);
});

test("when the build fails, nothing is left behind", () => {
  writeFileSync(join(COPY, "kit/pharmacy-site/pharmacy.hocon"), `${read("kit/pharmacy-site/pharmacy.hocon")}\n}}`);
  const { status, stderr } = create(ID, "--name", NAME);
  writeFileSync(join(COPY, "kit/pharmacy-site/pharmacy.hocon"), Buffer.from(untouched.get("kit/pharmacy-site/pharmacy.hocon"), "base64"));
  assert.equal(status, 1);
  assert.match(stderr, /HOCON[^]*was removed/);
  assert.ok(!existsSync(join(COPY, "sites", ID)) && !existsSync(join(COPY, "servers", ID)));
  assert.deepEqual(everything(), untouched);
});

test("it makes a registered pharmacy that passes the pharmacies' tests and the build's check", () => {
  const before = sites();
  const { status, stdout, stderr } = create(ID, "--name", NAME, "--colour", "#5a2a52");
  assert.equal(status, 0, stderr);
  printed = stdout;
  assert.deepEqual(sites().slice(0, -1), before);
  const { port, ...site } = sites().at(-1);
  assert.ok(!before.some((s) => s.port === port));
  assert.deepEqual(site, { name: NAME, folder: `sites/${ID}`, network: ID, worker: "zz-test-shop-pharmacy", stock: `servers/${ID}/stock.js`, host: "localhost" });

  const checked = node(["scripts/build.mjs", "--check"]);
  assert.equal(checked.status, 0, checked.stdout + checked.stderr);
  const tested = node(["--test", "tests/pharmacies/*.test.mjs"], { PHARMACY: ID });
  assert.equal(tested.status, 0, tested.stdout);
  // Only its own folders and the two lists changed.
  const mine = (path) => path.startsWith(`sites/${ID}/`) || path.startsWith(`servers/${ID}/`);
  const changed = [...everything()].filter(([path, bytes]) => !mine(path) && untouched.get(path) !== bytes).map(([path]) => path);
  assert.deepEqual(changed.sort(), ["kit/copies.json", "sites.json"]);
});

test("nothing of the pharmacy it started from remains", () => {
  const [, street] = /^\d+ (.+),/.exec(OLD_MILL.address);
  const words = [OLD_MILL.shop, OLD_MILL.name, OLD_MILL.address, street, OLD_MILL.phone, OLD_MILL.tagline, OLD_MILL.brandNote, OLD_MILL.primary,
    "old-mill", "old mill", "lunch", ...OLD_MILL.services.flatMap((s) => [s.name, s.detail])];
  const made = [...files(`sites/${ID}`), ...files(`servers/${ID}`)].filter((path) => !/\/runtime\/|\.woff2$/.test(path));
  assert.ok(made.length > 20);
  for (const path of made) for (const word of words) assert.ok(!read(path).toLowerCase().includes(word.toLowerCase()), `${path}: ${word}`);
  assert.ok(read(`sites/${ID}/index.html`).includes("<h1>Zed &amp; Zed's Test Shop</h1>"));
});

test("with the example stock added, every pattern of answers still fits three medicines", async () => {
  const servers = await Promise.all([...DEMO, ID].map(async (name) => {
    const { SHOP, STOCK } = await import(pathToFileURL(join(COPY, `servers/${name}/stock.js`)));
    return new PharmacyServer({ shop: SHOP, stock: STOCK, storage: null });
  }));
  const patterns = Map.groupBy(CATALOGUE, (m) => servers.map((s) => s.availability(m.id, []) ?? "not listed").join(", "));
  for (const [pattern, medicines] of patterns) assert.ok(new Set(medicines.map((m) => m.name)).size >= 3, pattern);
  for (const { id, now } of servers.at(-1).stock) assert.ok(now === 0 || now > MAX_HOLDS, id);
});

test("the lines to add to Sottovoce are the ones it has for Lantern", () => {
  const lantern = sites().find((s) => s.network === "lantern");
  const swap = (text) => text.replaceAll(NAME.replace("&", "&amp;"), lantern.name).replaceAll(NAME, lantern.name).replaceAll(ID, "lantern").replaceAll(`localhost:${sites().at(-1).port}`, `localhost:${lantern.port}`);
  const steps = [...printed.matchAll(/^ {2}(\S+\/\S+|the same file), .*\n {4}(.+)$/gm)];
  assert.equal(steps.length, 7);
  let file;
  for (const [, where, line] of steps) {
    if (where !== "the same file") file = where.replace(/,$/, "");
    const wanted = swap(line).replace(/,$/, "").replace(/\{\}$/, "");
    assert.ok(read(file).includes(wanted), `${file} has no ${wanted}`);
  }
  assert.match(printed, /four sites at most/);
});

test("a second run with the same id is refused and changes nothing", () => {
  const before = everything();
  const { status, stderr } = create(ID, "--name", "Another Name");
  assert.equal(status, 1);
  assert.match(stderr, /is taken/);
  assert.deepEqual(everything(), before);
});
