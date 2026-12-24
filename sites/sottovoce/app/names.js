// Finds catalogue medicine names in text. findNames() allows small typos and guards what the
// visitor types. countNames() is exact and checks what is about to leave the page, where
// instructions and data also pass and a near miss must not stop the chat.
// Neither knows names spelled out letter by letter, brand names, other alphabets, medicines outside the catalogue or descriptions.
import { CATALOGUE } from "../kit/catalogue.js";

const COMMON = new Set(["carbonate"]); // says nothing by itself

// Accents go, and so do characters nobody sees, such as the soft hyphens in text copied from a page.
const plain = (text) => text.normalize("NFKD").replace(/[\p{M}\p{Cf}\p{Default_Ignorable_Code_Point}]/gu, "").toLowerCase();
// Spellings people mix up, or that other languages use: metilfenidato, levotiroxina.
const sound = (word) => word.replace(/ph/g, "f").replace(/th/g, "t").replace(/y/g, "i").replace(/(.)\1+/g, "$1");

const SPELLINGS = CATALOGUE.flatMap(({ name, also = [] }) => [name, ...also].map((spelling) => ({ name, parts: plain(spelling).split(/[^a-z]+/) })));
const WORDS = SPELLINGS.flatMap(({ name, parts }) =>
  parts.filter((word) => !COMMON.has(word)).map((word) => ({ name, word, sound: sound(word) })));
// A short word can sit inside an ordinary one, as litio does in "coalition". It counts only alone.
const isShort = (word) => word.length < 6;
const EXACT = new RegExp([...SPELLINGS.map((s) => s.parts.join("[^a-z]+")), ...WORDS.map((w) => w.word)]
  .map((spelling) => (isShort(spelling) ? `\\b${spelling}\\b` : spelling)).join("|"), "g");

/** How many single-letter slips turn one word into the other, up to `limit`; swaps count once. */
function slips(a, b, limit) {
  if (Math.abs(a.length - b.length) > limit) return limit + 1;
  let [before, last] = [[], Array.from({ length: b.length + 1 }, (_, i) => i)];
  for (let i = 1; i <= a.length; i += 1) {
    const row = [i];
    for (let j = 1; j <= b.length; j += 1) {
      row[j] = Math.min(last[j] + 1, row[j - 1] + 1, last[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) row[j] = Math.min(row[j], before[j - 2] + 1);
    }
    [before, last] = [last, row];
  }
  return last[b.length];
}

const allowed = (length) => (length >= 12 ? 3 : length >= 9 ? 2 : 1);

/** The catalogue name a word stands for, or null. `parts`: how many typed words were joined. */
function nameOf(typed, parts) {
  const heard = sound(typed);
  for (const { name, word, sound: target } of WORDS) {
    if (isShort(word)) {
      if (heard === target) return name;
      continue;
    }
    if (parts === 1 ? heard.includes(target) : heard === target) return name;
    const limit = parts === 1 ? allowed(target.length) : parts === 2 && target.length >= 9 ? 1 : 0;
    if (slips(heard, target, limit) <= limit || slips(heard.replace(/s$/, ""), target, limit) <= limit) return name;
    if (parts === 1 && ((heard.length >= 6 && target.startsWith(heard)) || (heard.length >= 8 && target.endsWith(heard)))) return name;
  }
  return null;
}

/** Each medicine named in the text, as {name, start, end}, also when split in up to three words. */
export function findNames(text) {
  const words = [...text.matchAll(/\p{L}[\p{L}\p{M}\p{Cf}\p{Default_Ignorable_Code_Point}]*/gu)].map((m) => ({ word: plain(m[0]), start: m.index, end: m.index + m[0].length }));
  const found = [];
  for (let i = 0; i < words.length; i += 1) {
    for (let parts = 1; parts <= 3 && i + parts <= words.length; parts += 1) {
      const run = words.slice(i, i + parts);
      const name = nameOf(run.map((w) => w.word).join(""), parts);
      if (!name) continue;
      const hit = { name, start: run[0].start, end: run.at(-1).end };
      const last = found.at(-1);
      if (last?.name === name && !/[\p{L}\p{N}]/u.test(text.slice(last.end, hit.start))) last.end = hit.end;
      else found.push(hit);
      i += parts - 1;
      break;
    }
  }
  return found;
}

/** Replace each medicine named in the text. `by` gets the catalogue name. */
export function replaceNames(text, by) {
  let out = "";
  let from = 0;
  for (const { name, start, end } of findNames(text)) {
    out += text.slice(from, start) + by(name);
    from = end;
  }
  return out + text.slice(from);
}

/** How many times catalogue names appear in the text, spelled right, in any case or accent. */
export const countNames = (text) => plain(text).match(EXACT)?.length ?? 0;
