// Make a working pharmacy from the kit:
//   npm run new-pharmacy -- fern_hill --name "Fern Hill Pharmacy"
// Optional: --address "2 Fern Road, Marlhaven" --phone 555-0142 --colour "#5a2a52"
//
// Its page starts as Old Mill's, without what is about Old Mill. shop.js and the stock are written
// here and the build adds the rest. Everything is checked first, and a failed step is undone.
import { spawnSync } from "node:child_process";
import { cpSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { parseArgs } from "node:util";
import { localOrigin, ROOT } from "./lib.mjs";
import { countNames } from "../sites/sottovoce/app/names.js";
import { SHOP as SOURCE } from "../sites/old_mill/shop.js";

const USAGE = 'npm run new-pharmacy -- fern_hill --name "Fern Hill Pharmacy" [--address "2 Fern Road, Marlhaven"] [--phone 555-0142] [--colour "#5a2a52"]';
const FROM = join(ROOT, "sites", SOURCE.shop);
const RECORDS = ["sites.json", "kit/copies.json"].map((path) => join(ROOT, path));

// Added to the three demo pharmacies, this still leaves at least three medicines for every pattern
// of answers, and no shelf that reservations can empty. See kit/tests/stock.test.mjs for why.
const STOCK = [
  { id: "amoxicillin-500", now: 208, tomorrow: true },
  { id: "furosemide-40", now: 212, tomorrow: true },
  { id: "insulin-glargine-100", now: 0, tomorrow: true },
  { id: "levothyroxine-50", now: 0, tomorrow: true },
  { id: "metformin-500", now: 204, tomorrow: true },
  { id: "salbutamol-100", now: 0, tomorrow: true },
  { id: "sertraline-50", now: 0, tomorrow: true },
];

function refuse(reason) {
  console.error(`${reason}\nNothing was changed. Usage:\n  ${USAGE}`);
  process.exit(1);
}

/** The command's words, checked. The build copies the name into JSON and HOCON as it is. */
function readRequest(sites) {
  let args;
  try {
    const text = { type: "string" };
    args = parseArgs({ allowPositionals: true, options: { name: text, address: text, phone: text, colour: text } });
  } catch (error) {
    refuse(error.message);
  }
  const { positionals: [id, ...more], values } = args;
  if (!id || more.length > 0) refuse("Give one id, such as fern_hill, and put a name with spaces in quotes.");
  if (id.length > 40 || !/^[a-z]+(_[a-z]+)*$/.test(id)) refuse(`"${id}" cannot be an id. Use lowercase letters, with single underscores between words.`);
  const folders = [`sites/${id}`, `servers/${id}`];
  if (sites.some((s) => s.network === id) || folders.some((f) => existsSync(join(ROOT, f)))) refuse(`"${id}" is taken: see sites.json, sites/ and servers/.`);

  let port = 8080;
  while (sites.some((s) => s.port === port)) port += 1;
  const { name, address = "1 Example Street, Marlhaven", phone = `555-01${String(port % 100).padStart(2, "0")}`, colour = "#1f4a6b" } = values;
  if (!name || !/^[\p{L}\p{N}][\p{L}\p{N} .'&-]{1,59}$/u.test(name)) refuse("Give a --name of 2 to 60 letters, digits, spaces and . ' & -");
  if (sites.some((s) => s.name.toLowerCase() === name.toLowerCase())) refuse(`Another site is called "${name}".`);
  if (!/^[\p{L}\p{N} .,'&/-]{3,100}$/u.test(address)) refuse("--address takes up to 100 letters, digits, spaces and . , ' & / -");
  if (!/^\d[\d -]{3,18}\d$/.test(phone)) refuse("--phone takes digits, spaces and hyphens. Numbers from 555-0100 to 555-0199 are kept for fiction.");
  if (!/^#[0-9a-f]{6}$/i.test(colour) || contrastWithWhite(colour) < 4.5) refuse('--colour takes six digits, such as "#5a2a52", and must be dark enough for white text.');
  // As Sottovoce checks what it sends: one of these words there would stop every message.
  if (countNames(`${name} ${address}`) > 0) refuse("The name and the address reach the AI, so they cannot contain a medicine's name, or a part of one.");
  return { id, name, address, phone, colour: colour.toLowerCase(), port };
}

const channels = (colour) => [1, 3, 5].map((i) => parseInt(colour.slice(i, i + 2), 16));
/** The colour moved towards black (0) or white (255). */
const towards = (colour, end, part) => `#${channels(colour).map((c) => Math.round(c + (end - c) * part).toString(16).padStart(2, "0")).join("")}`;
function contrastWithWhite(colour) {
  const [r, g, b] = channels(colour).map((c) => (c / 255 <= 0.04045 ? c / 255 / 12.92 : ((c / 255 + 0.055) / 1.055) ** 2.4));
  return 1.05 / (0.2126 * r + 0.7152 * g + 0.0722 * b + 0.05);
}

const shopFile = ({ id, name, address, phone, colour, callers }) => `// Everything about this pharmacy that its page and its assistant say. All of it is invented.
const WEEKDAY = [["09:00", "17:30"]];

export const SHOP = {
  shop: ${JSON.stringify(id)},
  name: ${JSON.stringify(name)},
  primary: ${JSON.stringify(colour)},
  callers: ${JSON.stringify(callers)}, // the exact Sottovoce origins that may reserve here
  tagline: "An example pharmacy, made with the Sottovoce kit.",
  brandNote: "Its hours, services and stock are placeholders, for whoever runs this copy to change.",
  address: ${JSON.stringify(address)},
  phone: ${JSON.stringify(phone)},
  timeZone: "Europe/London",
  hours: { mon: WEEKDAY, tue: WEEKDAY, wed: WEEKDAY, thu: WEEKDAY, fri: WEEKDAY, sat: [["10:00", "14:00"]], sun: [] },
  services: [
    { name: "Prescriptions", detail: "Hand them in and collect them at the counter." },
    { name: "Questions for the pharmacist", detail: "Ask at the counter, or phone." },
  ],
};
`;

const stockFile = (id) => `// Invented, so it can be in a public repository. A real stock list is for the server only.
// Never copy this into sites/, which browsers read. The ids are those of kit/catalogue.js.
// \`now\` counts packs on the shelf. \`tomorrow\` means the pharmacy can order one for tomorrow.
//
// The AI sees which pharmacies have "item 1", so a change here can give a medicine away: see
// kit/tests/stock.test.mjs, which checks the three demo pharmacies.
export { SHOP } from "../../sites/${id}/shop.js";
export const STOCK = [
${STOCK.map((s) => `  { id: "${s.id}", now: ${s.now}, tomorrow: ${s.tomorrow} },`).join("\n")}
];
`;

/** The source's own page, style and icon, saying nothing about the source any more. */
function pageFiles({ id, name, phone, colour }) {
  const read = (file) => readFileSync(join(FROM, file), "utf8");
  const styles = read("styles.css");
  const shades = [/--deep: (#\w{6})/, /\.window \{[^}]*background: (#\w{6})/].map((pattern) => pattern.exec(styles)?.[1]);
  if (shades.includes(undefined)) throw new Error(`sites/${SOURCE.shop}/styles.css changed: scripts/new-pharmacy.mjs no longer finds its colours.`);
  const html = name.replaceAll("&", "&amp;");
  const swaps = [
    [/<title>.*<\/title>/g, `<title>${html}</title>`],
    [SOURCE.name, html],
    [SOURCE.shop, id],
    [SOURCE.tagline, "An example pharmacy, made with the Sottovoce kit."],
    [SOURCE.phone, phone],
    [/ We close for lunch\./g, ""],
    [SOURCE.primary, colour],
    [shades[0], towards(colour, 0, 0.28)],
    [shades[1], towards(colour, 255, 0.12)],
  ];
  const traces = [SOURCE.name, SOURCE.shop, SOURCE.phone, SOURCE.tagline, SOURCE.brandNote, SOURCE.address, SOURCE.address.split(/^\d+ |, /)[1], "lunch", ...SOURCE.services.flatMap((s) => [s.name, s.detail])];
  return ["index.html", "styles.css", "favicon.svg"].map((file) => {
    const text = swaps.reduce((all, [from, to]) => all.replaceAll(from, () => to), read(file));
    const trace = traces.find((words) => text.toLowerCase().includes(words.toLowerCase()));
    if (trace) throw new Error(`The new ${file} would still say "${trace}", which is about ${SOURCE.name}.`);
    return [file, text];
  });
}

const nextSteps = ({ id, name }, site) => {
  const origin = localOrigin(site);
  return `
${name} is ready in sites/${id}/ and servers/${id}/, on port ${site.port}.

Next:
  1. Make it yours: sites/${id}/shop.js, index.html, styles.css and favicon.svg, and the invented
     stock in servers/${id}/stock.js. Then: npm run build
  2. npm test, then npm run check
  3. npm run dev, and open ${origin}/

Any agentic website may ask it. Sottovoce does not yet, although the new page links to it.
One message reaches four sites at most, so Sottovoce can ask four pharmacies and no more.
To add this one, put each line first in its list, so that the commas are right:

  sites/sottovoce/app/pharmacies.js, in PHARMACIES
    { id: "${id}", name: ${JSON.stringify(name)}, origin: "${origin}" },
  sites/sottovoce/agent-manifest.json, in allowed_peers
    "${origin}",
  sites/sottovoce/sottovoce.hocon, in link_labels
    "${origin}/${id}": ${JSON.stringify(name)},
  the same file, in from_downstream of sottovoce_guide
    "sealed_answer_${id}",
  the same file, in the tools of sottovoce_guide and of reservation_desk
    "${origin}/${id}",
  sites/sottovoce/index.html, in pharmacy-links
    <li><a href="${origin}/">${name.replaceAll("&", "&amp;")}</a></li>
  tests/sottovoce/helpers.mjs, in STOCK
    ${id}: {},

In sottovoce.hocon, also write ${id} wherever the text lists the pharmacies' ids, and in
index.html correct "three". Then run npm run build and npm test: some tests in tests/sottovoce
list what the three demo pharmacies answer, and will ask for a fourth answer.`;
};

const config = JSON.parse(readFileSync(RECORDS[0], "utf8"));
const request = readRequest(config.sites);
const { id, name, port } = request;
const site = { name, folder: `sites/${id}`, network: id, worker: `${id.replaceAll("_", "-")}-pharmacy`, stock: `servers/${id}/stock.js`, host: "localhost", port };
const callers = config.sites.filter((s) => !s.stock).map(localOrigin);
let page;
try {
  page = pageFiles(request);
} catch (error) {
  refuse(error.message);
}

const before = RECORDS.map((path) => readFileSync(path));
const folders = [site.folder, `servers/${id}`].map((folder) => join(ROOT, folder));
// Ctrl+C ends the build, which is a step that failed. Without this it would end the undoing too.
process.on("SIGINT", () => {});
try {
  const [public_, server] = folders;
  for (const folder of folders) mkdirSync(folder);
  for (const [file, text] of page) writeFileSync(join(public_, file), text);
  cpSync(join(FROM, "fonts"), join(public_, "fonts"), { recursive: true });
  writeFileSync(join(public_, "shop.js"), shopFile({ ...request, callers }));
  writeFileSync(join(server, "stock.js"), stockFile(id));
  cpSync(join(ROOT, "servers", SOURCE.shop, "worker.js"), join(server, "worker.js")); // it names no pharmacy
  writeFileSync(RECORDS[0], `${JSON.stringify({ ...config, sites: [...config.sites, site] }, null, 2)}\n`);
  const built = spawnSync(process.execPath, [join(ROOT, "scripts/build.mjs"), id], { cwd: ROOT, encoding: "utf8" });
  if (built.status !== 0) throw new Error(`${built.stdout}${built.stderr}\nThe build failed.`);
} catch (error) {
  for (const folder of folders) rmSync(folder, { recursive: true, force: true });
  RECORDS.forEach((path, i) => writeFileSync(path, before[i]));
  console.error(`${error.message}\nEverything this command had made was removed.`);
  process.exit(1);
}
console.log(nextSteps(request, site));
