// What one pharmacy says about itself. scripts/test.mjs runs these for each pharmacy, named in
// PHARMACY. The opening hours themselves are tested in kit/tests/hours.test.mjs.
import assert from "node:assert/strict";
import { readdir, readFile } from "node:fs/promises";
import test from "node:test";
import { CATALOGUE } from "../../kit/catalogue.js";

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

test("no file that this site serves names a medicine", async () => {
  for (const file of await readdir(site, { recursive: true, withFileTypes: true })) {
    if (!file.isFile() || /runtime|fonts/.test(file.parentPath)) continue;
    const text = (await readFile(`${file.parentPath}/${file.name}`, "utf8")).toLowerCase();
    for (const { id, name } of CATALOGUE) assert.ok(!text.includes(id) && !text.includes(name.toLowerCase()), `${file.name}: ${id}`);
  }
});
