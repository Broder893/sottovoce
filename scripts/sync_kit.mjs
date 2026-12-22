// Copy the shared files into each site. A site is deployed alone, on its own origin, so it
// cannot import from kit/. Called by build.mjs; with --check nothing is written.
//
//   every site       runtime/ from the official skill, unchanged
//   sites/sottovoce  kit/sealed-search.js and kit/catalogue.js
//   every pharmacy   all of kit/pharmacy-site/. In .hocon and .json files __SHOP__, __NAME__
//                    and __PRIMARY__ come from the site's own shop.js, and pharmacy.hocon is
//                    renamed after its network. shop.js, index.html and styles.css are the site's.
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { pathToFileURL } from "node:url";
import { ROOT, SKILL } from "./lib.mjs";

const PATIENT_FILES = ["sealed-search.js", "catalogue.js"];
const TEMPLATE = join(ROOT, "kit/pharmacy-site");

const filesIn = (folder) =>
  existsSync(folder)
    ? readdirSync(folder, { recursive: true, withFileTypes: true }).filter((f) => f.isFile()).map((f) => join(f.parentPath, f.name).slice(folder.length + 1))
    : [];

/** What a site must contain, as a Map from path to bytes. */
async function sharedFiles(site) {
  const files = new Map(filesIn(join(SKILL, "runtime")).map((f) => [`runtime/${f}`, readFileSync(join(SKILL, "runtime", f))]));
  if (!site.stock) {
    for (const f of PATIENT_FILES) files.set(`kit/${f}`, readFileSync(join(ROOT, "kit", f)));
    return files;
  }
  const { SHOP } = await import(pathToFileURL(join(ROOT, site.folder, "shop.js")));
  if (SHOP.shop !== site.network) throw new Error(`${site.folder}/shop.js: shop must be "${site.network}", as in sites.json.`);
  const words = { __SHOP__: SHOP.shop, __NAME__: SHOP.name, __PRIMARY__: SHOP.primary };
  for (const f of filesIn(TEMPLATE)) {
    let bytes = readFileSync(join(TEMPLATE, f));
    if (/\.(hocon|json)$/.test(f)) bytes = Buffer.from(bytes.toString().replace(/__(SHOP|NAME|PRIMARY)__/g, (word) => words[word]));
    files.set(f === "pharmacy.hocon" ? `${site.network}.hocon` : f, bytes);
  }
  return files;
}

/** Bring one site up to date. Returns the paths that were missing, different or left over. */
export async function syncKit(site, { check = false } = {}) {
  const folder = join(ROOT, site.folder);
  const files = await sharedFiles(site);
  const stale = [];
  for (const [path, bytes] of files) {
    const target = join(folder, path);
    if (existsSync(target) && readFileSync(target).equals(bytes)) continue;
    stale.push(path);
    if (check) continue;
    mkdirSync(dirname(target), { recursive: true });
    writeFileSync(target, bytes);
  }
  for (const f of filesIn(join(folder, "runtime"))) {
    if (files.has(`runtime/${f}`)) continue;
    stale.push(`runtime/${f}`);
    if (!check) rmSync(join(folder, "runtime", f));
  }
  return stale;
}
