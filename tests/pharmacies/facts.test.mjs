// What one pharmacy says about itself. scripts/test.mjs runs these for each pharmacy, named in
// PHARMACY. The opening hours themselves are tested in kit/tests/hours.test.mjs.
import assert from "node:assert/strict";
import { copyFile, mkdir, mkdtemp, readdir, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { pathToFileURL } from "node:url";
import { CATALOGUE } from "../../kit/catalogue.js";
import { StubDocument } from "../../.claude/skills/agentify-website/templates/tests/stub_document.mjs";
import { StubElement } from "../../.claude/skills/agentify-website/templates/tests/stub_element.mjs";

const site = new URL(`../../sites/${process.env.PHARMACY ?? "old_mill"}/`, import.meta.url);
const { pharmacyInfo } = await import(new URL("pharmacy.js", site));
const { SHOP } = await import(new URL("shop.js", site));

test("this shop's own facts are complete", () => {
  const info = pharmacyInfo(Date.parse("2027-01-11T15:00Z"));
  for (const key of ["name", "about", "address", "phone"]) assert.ok(info[key], key);
  assert.equal(Object.keys(info.hoursThisWeek).length, 7);
  assert.equal(info.hoursToday, info.hoursThisWeek.Monday);
  assert.equal(info.open, true);
  assert.ok(info.services.length > 0);
  assert.equal(info.now, "Monday 11 January 2027, 15:00 GMT");
  assert.match(info.askingAboutStock, new RegExp(SHOP.phone));
  // A misspelt day or time would silently close the shop.
  for (const [key, ranges] of Object.entries(SHOP.hours)) {
    assert.match(key, /^(mon|tue|wed|thu|fri|sat|sun)$/);
    for (const time of ranges.flat()) assert.match(time, /^([01]\d|2[0-4]):[0-5]\d$/);
  }
});

/** Run site.js in a stub page with a stub runtime. Returns the chat's first message. */
async function greeting(t, engine) {
  const folder = await mkdtemp(join(tmpdir(), "chat-"));
  t.after(() => rm(folder, { recursive: true }));
  await mkdir(join(folder, "runtime"));
  await writeFile(join(folder, "package.json"), '{ "type": "module" }');
  await writeFile(join(folder, "runtime/index.js"), `export const boot = async () => (${JSON.stringify({ engine })});`);
  await copyFile(new URL("site.js", site), join(folder, "site.js"));
  globalThis.document = new StubDocument();
  const first = Object.assign(new StubElement("div"), { textContent: "The runtime's own long message." });
  const root = document.querySelector("#agent-app");
  for (const [selector, found] of [[".ns-msg.bot", first], [".ns-settings"], [".ns-settings-body"], ["#ns-input"], ["#ns-msgs", new StubElement("div")]]) root.provide(selector, found ? [found] : []);
  await import(pathToFileURL(join(folder, "site.js")));
  return first.textContent;
}

test("the chat starts with a short plain sentence, with a key and without one", async (t) => {
  assert.match(await greeting(t, { byokKey: "a key" }), /^Hello\. Ask me about opening hours/);
  for (const byokKey of ["", "demo"]) {
    const text = await greeting(t, { byokKey });
    assert.match(text, /add an AI provider key/);
    assert.ok(text.length <= 130 && text.split(". ").length === 1, text);
  }
});

// The height of the smallest phone link's text on each page, measured in a browser.
// A new pharmacy's page starts as Old Mill's.
const PHONE_TEXT = { harbour_street: 16, lantern: 19 }[SHOP.shop] ?? 25;

test("phone links are at least 24 px tall, and 44 px on phones", async () => {
  const css = await readFile(new URL("styles.css", site), "utf8");
  // The margin takes back what the padding adds, so the layout stays the same.
  const paddings = [...css.matchAll(/a\[href\^="tel:"\] \{ padding-block: (\d+)px; margin-block: -\1px; \}/g)].map((m) => Number(m[1]));
  assert.equal(paddings.length, 2);
  assert.ok(PHONE_TEXT + 2 * paddings[0] >= 24);
  assert.ok(PHONE_TEXT + 2 * paddings[1] >= 44);
});

test("no file that this site serves names a medicine", async () => {
  for (const file of await readdir(site, { recursive: true, withFileTypes: true })) {
    if (!file.isFile() || /runtime|fonts/.test(file.parentPath)) continue;
    const text = (await readFile(`${file.parentPath}/${file.name}`, "utf8")).toLowerCase();
    for (const { id, name } of CATALOGUE) assert.ok(!text.includes(id) && !text.includes(name.toLowerCase()), `${file.name}: ${id}`);
  }
});
