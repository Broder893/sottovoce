// The chat check: what it must stop, and the ordinary sentences it must let through.
import assert from "node:assert/strict";
import test from "node:test";
import { CATALOGUE } from "../../sites/sottovoce/kit/catalogue.js";
import { checkMessage } from "../../sites/sottovoce/app/guard.js";
import { countNames, findNames, replaceNames } from "../../sites/sottovoce/app/names.js";
import { ORDINARY } from "./ordinary.mjs";

const NAMED = {
  Amoxicillin: ["amoxicillin", "amoxycillin", "amoxicilin", "amoxcillin", "Amoxicilina", "amoxi-cillin"],
  Atomoxetine: ["atomoxetine", "atomoxetin", "atomoxatine", "atomoxetina"],
  Clozapine: ["clozapine", "clozapin", "CLOZAPINE", "clozapina", "clozpine"],
  Estradiol: ["estradiol", "oestradiol", "estradoil", "estradiól"],
  Furosemide: ["furosemide", "frusemide", "furosemid", "furosamide", "furosémide"],
  "Insulin glargine": ["insulin glargine", "insulin", "glargine", "insuline", "my insulins", "Insulin-Glargine"],
  Lamotrigine: ["lamotrigine", "lamotrigin", "lamotragine", "lamotrigina"],
  Levothyroxine: ["levothyroxine", "levothyroxin", "levotiroxina", "lévothyroxine", "thyroxine", "L-thyroxin", "levo thyroxine", "levothiroxine"],
  Lisdexamfetamine: ["lisdexamfetamine", "lisdexamphetamine", "lisdexanfetamine", "dexamfetamine", "lis dex amfetamine"],
  "Lithium carbonate": ["lithium", "lithium carbonate", "litium", "lithum", "litio", "carbonato di litio"],
  Metformin: ["metformin", "metformine", "metfromin", "meformin", "met formin", "metformin's", "METFORMIN"],
  Methotrexate: ["methotrexate", "metotrexate", "methotrexat", "metho-trexate"],
  Methylphenidate: ["methylphenidate", "methylfenidate", "metilfenidato", "methyl phenidate", "methylphenidat", "metylphenidate", "methylphenidates", "methyl phen idate", "méthylphénidate", "Methyl-Phenidate"],
  Quetiapine: ["quetiapine", "quetiapin", "quietapine", "quetiapina"],
  Salbutamol: ["salbutamol", "salbutomol", "salbutamal", "salbutamols", "albuterol", "albuterool"],
  Semaglutide: ["semaglutide", "semaglutid", "semaglutida", "semiglutide"],
  Sertraline: ["sertraline", "sertralin", "setraline", "sertralina"],
  "Emtricitabine/tenofovir": ["emtricitabine", "tenofovir", "emtricitabine/tenofovir", "tenofavir"],
};

test("every catalogue name is covered by the examples", () => {
  assert.deepEqual(Object.keys(NAMED).sort(), [...new Set(CATALOGUE.map((m) => m.name))].sort());
});

for (const [name, spellings] of Object.entries(NAMED)) {
  test(`finds ${name} with typos, accents, case, hyphens, spaces and plurals`, () => {
    for (const typed of spellings) {
      for (const text of [typed, `Who has ${typed} today?`, `(${typed.toUpperCase()}), please`]) {
        assert.deepEqual([...new Set(findNames(text).map((h) => h.name))], [name], text);
      }
    }
  });
}

test("lets ordinary sentences through", () => {
  assert.ok(ORDINARY.length >= 60);
  for (const text of ORDINARY) assert.deepEqual(findNames(text), [], text);
});

test("finds every name in a sentence, and where it is", () => {
  const text = "Has anyone metformin 500 mg, or méthyl-phenidate?";
  assert.deepEqual(findNames(text).map(({ start, end }) => text.slice(start, end)), ["metformin", "méthyl-phenidate"]);
  assert.equal(replaceNames(text, () => "item 1"), "Has anyone item 1 500 mg, or item 1?");
  assert.equal(findNames("lithium carbonate, insulin glargine").length, 2);
});

test("a message is rewritten only when every medicine in it has one number", () => {
  const list = [{ item: 1, name: "Metformin" }, { item: 2, name: "Methylphenidate" }, { item: 3, name: "Methylphenidate" }];
  assert.equal(checkMessage("Who has item 1?", list), null);
  assert.equal(checkMessage("Who has metfromin today?", list).rewrite, "Who has item 1 today?");
  assert.deepEqual(checkMessage("metformin and sertraline", list), { name: "Sertraline", rewrite: "" });
  assert.deepEqual(checkMessage("who has methylphenidate", list), { name: "Methylphenidate", rewrite: "" });
});

test("the exact count finds names, parts of names and ids, and nothing else", () => {
  for (const { id, name, also = [] } of CATALOGUE) {
    for (const spelling of [name, ...also]) assert.ok(countNames(`x ${spelling.toUpperCase()} y`) >= 1, spelling);
    assert.ok(countNames(id) >= 1, id);
  }
  assert.equal(countNames("Insulin glargine and lithium\ncarbonate"), 2);
  assert.equal(countNames(ORDINARY.join("\n")), 0);
});

test("characters nobody sees do not hide a name, in the chat check or the last barrier", () => {
  for (const { name } of CATALOGUE) {
    for (const unseen of ["\u00ad", "\u200b", "\u2060", "\u034f"]) {
      const hidden = [...name].join(unseen);
      assert.equal(findNames(`I take ${hidden}.`)[0]?.name, name, name);
      assert.ok(countNames(hidden) >= 1, name);
    }
  }
  assert.equal(countNames("sertral\u00edne"), 1);
  assert.equal(findNames("sertral\u00edne")[0].name, "Sertraline");
  assert.equal(replaceNames("Who has met\u00adfor\u00admin?", () => "item 1"), "Who has item 1?");
});
