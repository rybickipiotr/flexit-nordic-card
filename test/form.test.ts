import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { form, type Field } from "../src/form.ts";
import { filterLimits, humidityLimits } from "../src/indicators.ts";
import { SECTIONS } from "../src/types.ts";

const all = (fields: Field[]): Field[] => fields.flatMap((field) => [field, ...all(field.schema ?? [])]);
const named = (language: string) => {
  const { schema, computeLabel } = form(language);
  return Object.fromEntries(all(schema).filter((field) => field.selector).map((field) => [field.name, computeLabel(field)]));
};

test("the form has every option of the card, apart from the ids of single entities and the one that hides a section", () => {
  const source = readFileSync(new URL("../src/types.ts", import.meta.url), "utf8");
  const options = [.../interface CardConfig \{(.*?)\n\}/s.exec(source)![1]!.matchAll(/^ {2}(\w+)\?:/gm)].map(([, name]) => name!);
  assert.ok(options.length > 10);
  assert.deepEqual(Object.keys(named("en")).sort(), options.filter((name) => !["type", "entities", "show_settings"].includes(name)).sort());
});

test("every field has a label in the language of the user", () => {
  const [en, pl] = [named("en"), named("pl")];
  for (const name of Object.keys(en)) {
    assert.ok(en[name] && pl[name], name);
    assert.notEqual(en[name], pl[name], name);
  }
  assert.equal(pl.device_id, "Centrala");
  assert.equal(named("de").device_id, en.device_id);
});

test("only a unit of the integration and only a power sensor can be chosen", () => {
  const fields = Object.fromEntries(all(form("en").schema).map((field) => [field.name, field.selector]));
  assert.deepEqual(fields.device_id, { device: { integration: "flexit_bacnet" } });
  assert.deepEqual(fields.power_entity, { entity: { filter: { domain: "sensor", device_class: "power" } } });
});

test("each section can be hidden and has a name", () => {
  const field = all(form("pl").schema).find(({ name }) => name === "hide")!;
  const { options } = (field.selector as { select: { options: { value: string; label: string }[] } }).select;
  assert.deepEqual(options.map(({ value }) => value), [...SECTIONS]);
  assert.ok(options.every(({ label }) => label));
});

test("the hints name the values that hold when a field is empty", () => {
  const { schema, computeHelper } = form("en");
  const hint = (name: string) => computeHelper(all(schema).find((field) => field.name === name)!);
  const { warning, alert } = filterLimits({});
  assert.match(hint("filter_warning_days")!, new RegExp(`\\b${warning}\\b`));
  assert.match(hint("filter_alert_days")!, new RegExp(`\\b${alert}\\b`));
  const names = ["humidity_alert_below", "humidity_warning_below", "humidity_warning_above", "humidity_alert_above"];
  humidityLimits({}).forEach((limit, i) => assert.match(hint(names[i]!)!, new RegExp(`\\b${limit}\\b`)));
  assert.equal(hint("read_only"), undefined);
});

test("no text of the editor is unused", () => {
  const { option, hint, section } = JSON.parse(readFileSync(new URL("../src/translations/en.json", import.meta.url), "utf8"));
  assert.deepEqual(Object.keys(option).sort(), [...Object.keys(named("en")), "months", "days", "position_state", "position_name"].sort());
  assert.deepEqual(Object.keys(section), [...SECTIONS]);
  const { schema, computeHelper } = form("en");
  const hints = all(schema).map(computeHelper).join("\n");
  for (const [key, text] of Object.entries<string>(hint)) assert.ok(hints.includes(text.replace("{value}.", "")), key);
});
