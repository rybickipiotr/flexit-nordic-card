import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { test } from "node:test";
import { find, LANGUAGES, texts } from "../src/localize.ts";

const DIRECTORY = new URL("../src/translations/", import.meta.url);
const files = readdirSync(DIRECTORY);

/** Every text of a translation file by its full key. */
function flat(value: object, prefix = ""): Record<string, string> {
  return Object.assign({}, ...Object.entries(value).map(([key, item]) =>
    typeof item === "string" ? { [prefix + key]: item } : flat(item, `${prefix}${key}.`)));
}
const file = (name: string) => flat(JSON.parse(readFileSync(new URL(name, DIRECTORY), "utf8")));
const placeholders = (text: string) => [...text.matchAll(/\{\w+\}/g)].map(String).sort();

test("the card uses every translation file", () => {
  assert.deepEqual(Object.keys(LANGUAGES).sort(), files.map((name) => name.replace(".json", "")).sort());
});

for (const name of files) {
  test(`${name} has the keys and placeholders of the English texts`, () => {
    const english = file("en.json");
    for (const [key, text] of Object.entries(file(name))) {
      assert.ok(key in english, `unknown key ${key}`);
      assert.notEqual(text.trim(), "", key);
      assert.deepEqual(placeholders(text), placeholders(english[key]!), key);
    }
  });
}

test("Polish is complete", () => {
  assert.deepEqual(Object.keys(file("pl.json")).sort(), Object.keys(file("en.json")).sort());
});

test("no text in the files is unused", () => {
  const source = ["", "draw/"].flatMap((directory) => {
    const url = new URL(`../src/${directory}`, import.meta.url);
    return readdirSync(url).filter((name) => name.endsWith(".ts")).map((name) => readFileSync(new URL(name, url), "utf8"));
  }).join("\n");
  // The keys of these sections are put together from a mode, an error, an air stream or an option.
  const composed = /^(mode|error|air|side|section|option)\./;
  const unused = Object.keys(file("en.json")).filter((key) => !composed.test(key) && !source.includes(`"${key}"`));
  assert.deepEqual(unused, []);
});

test("the language of the user is used, also with a region", () => {
  for (const language of ["pl", "pl-PL"]) assert.equal(texts(language).t("air.exhaust"), "Wyrzutnia");
  for (const language of ["en", "en-GB"]) assert.equal(texts(language).t("air.exhaust"), "Exhaust");
});

test("other languages fall back to English, together with the units", () => {
  const x = texts("nb");
  assert.equal(x.t("air.exhaust"), "Exhaust");
  assert.equal(x.time(27).replaceAll("\u00a0", " "), "1 day 3 hr");
  assert.equal(x.n(9.8, 1), "9,8");
});

test("a text that a translation lacks is shown in English", () => {
  assert.equal(find("air.supply", { air: { extract: "Fraluft" } }), "Supply");
  assert.equal(find("air.extract", { air: { extract: "Fraluft" } }), "Fraluft");
  assert.equal(find("air.supply", {}), "Supply");
});

test("numbers and times follow the language", () => {
  assert.equal(texts("pl").n(9.8, 1), "9,8");
  assert.equal(texts("en").n(-3, 1), "-3.0");
  assert.equal(texts("pl").time(51).replaceAll("\u00a0", " "), "2 dni 3 godz.");
});
