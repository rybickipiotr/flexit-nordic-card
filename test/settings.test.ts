import assert from "node:assert/strict";
import { test } from "node:test";
import { findEntities } from "../src/entities.ts";
import { texts } from "../src/localize.ts";
import { read } from "../src/reading.ts";
import { fit, saveCall, settings, target, type NumberControl, type Setting } from "../src/settings.ts";
import { DEVICE, fixture, type FixtureOptions } from "./fixture.ts";

function groups(options: FixtureOptions = {}, change?: (hass: ReturnType<typeof fixture>) => void) {
  const hass = fixture(options);
  change?.(hass);
  return settings(hass, DEVICE, read(hass, findEntities(hass, DEVICE), {}), texts(hass.locale.language));
}
const all = (...args: Parameters<typeof groups>) => groups(...args).flatMap((group) => group.settings);
const one = (entity: string, ...args: Parameters<typeof groups>) => all(...args).find((item) => item.entity === entity)!;
const temperature = (options: FixtureOptions = {}) => {
  const hass = fixture(options);
  return target(hass, DEVICE, read(hass, findEntities(hass, DEVICE), {}), texts(hass.locale.language));
};
const number = (setting: Setting) => setting.control as NumberControl;

test("groups every setting of the unit once", () => {
  const list = groups();
  assert.deepEqual(list.map((group) => [group.name, group.settings.length]), [
    ["Temperatura zadana", 2],
    ["Wentylatory", 10],
    ["Kominek", 1],
    ["Wilgotność", 6],
    ["Szybki wzrost wilgotności", 4],
    ["Free cooling", 5],
    ["Nagrzewnica", 1],
  ]);
  const entities = list.flatMap((group) => group.settings.map((item) => item.entity));
  assert.equal(new Set(entities).size, 29);
});

test("the cooker hood mode is a mode and not a setting", () => {
  assert.equal(one("switch.flexit_nordic_tryb_okapu"), undefined);
});

test("a unit without some of the settings has only the rest", () => {
  assert.deepEqual(groups({ upstreamOnly: true }).map((group) => group.name), ["Wentylatory", "Kominek", "Nagrzewnica"]);
  assert.equal(one("switch.flexit_nordic_grzejnik", { set: { electric_heater: "unavailable" } }), undefined);
  assert.equal(one("number.flexit_nordic_nawiew_dom", { set: { home_supply_fan_setpoint: "unknown" } }), undefined);
});

test("nothing can be set while the unit is offline", () => {
  const offline = Object.fromEntries(Object.values(fixture().entities).map((entity) => [entity.translation_key!, "unavailable"]));
  assert.deepEqual(groups({ set: offline }), []);
  assert.equal(temperature({ set: offline }), undefined);
});

test("a setting that the card does not know is shown with its name from Home Assistant", () => {
  const list = groups({}, (hass) => {
    for (const [entity_id, platform, device_id] of [
      ["number.tank", "flexit_bacnet", DEVICE],
      ["number.foreign", "other", DEVICE],
      ["number.second_unit", "flexit_bacnet", "device2"],
    ] as const) {
      hass.entities[entity_id] = { entity_id, translation_key: "hot_water", platform, device_id };
      hass.states[entity_id] = { entity_id, state: "50", attributes: { friendly_name: "Flexit Nordic Ciepła woda", min: 40, max: 60, step: 1 } };
    }
  });
  const other = list.at(-1)!;
  assert.deepEqual([other.name, other.settings.map((item) => [item.entity, item.name])], ["Inne", [["number.tank", "Ciepła woda"]]]);
});

test("the fans are a table of the modes", () => {
  const fans = groups().find((group) => group.rows)!;
  assert.deepEqual(fans.rows!.map((row) => [row.name, number(row.supply!).value, number(row.extract!).value]), [
    ["Poza domem", 35, 35], ["Dom", 70, 90], ["Wysoki", 100, 100], ["Kominek", 80, 70], ["Okap", 70, 75],
  ]);
  assert.equal(fans.rows![1]!.extract!.label, "Wentylatory: Dom, Wywiew");
});

test("a number has the range, the step and the unit of its entity", () => {
  assert.deepEqual(one("number.flexit_nordic_nawiew_poza_domem").control, { kind: "number", value: 35, min: 30, max: 70, step: 1, decimals: 0, unit: "%" });
  assert.deepEqual(one("number.flexit_nordic_wzrost_wylaczenie").control, { kind: "number", value: -0.3, min: -10, max: -0.3, step: 0.1, decimals: 1, unit: "" });
});

test("the options of a select have the names from Home Assistant", () => {
  assert.deepEqual(one("select.flexit_nordic_wzrost").control, {
    kind: "select",
    value: "extract_air",
    options: [["disabled", "Wyłączone"], ["extract_air", "Wilgotność powietrza wywiewanego"], ["room_max", "Najwyższa wilgotność pomieszczeń"]],
  });
});

test("the temperature of every mode can be set, whatever the unit does now", () => {
  const rows = (preset_mode: string) => groups({ climate: { preset_mode } })[0]!.settings.map((item) => [item.name, number(item).value]);
  for (const mode of ["away", "home", "high", "fireplace"]) assert.deepEqual(rows(mode), [["Poza domem", 22], ["Dom, Wysoki", 23]]);
});

test("the temperature of the present mode is the same setting as the one in the list", () => {
  for (const [preset_mode, row] of [["away", 0], ["home", 1]] as const) {
    const options = { climate: { preset_mode } };
    assert.deepEqual(temperature(options), groups(options)[0]!.settings[row]);
  }
});

test("the integration decides which temperature it is when that is not certain", () => {
  const uncertain: FixtureOptions[] = [
    { climate: { preset_mode: "high" } }, { climate: { preset_mode: "fireplace" } }, { climate: { preset_mode: "none" } },
    { climate: { preset_mode: "home" }, set: { cooker_hood_mode: "on" } }, { set: { flexit_bacnet: "off" } },
  ];
  for (const options of uncertain) {
    assert.deepEqual([temperature(options)!.entity, temperature(options)!.label], ["climate.flexit_nordic", "Temperatura zadana"]);
  }
});

test("without entities of its own the temperature of the present mode is the one of the climate entity", () => {
  const of = (preset_mode: string) => temperature({ upstreamOnly: true, climate: { preset_mode } })!;
  assert.deepEqual([of("away").label, of("home").label], ["Temperatura zadana: Poza domem", "Temperatura zadana: Dom, Wysoki"]);
  assert.deepEqual([of("away").entity, number(of("away")).value, number(of("home")).value], ["climate.flexit_nordic", 22, 23]);
  assert.notEqual(of("away").id, of("home").id);
});

test("the settings of the present mode are marked", () => {
  const marked = (options: FixtureOptions) => groups(options).flatMap((group) => [
    ...(group.rows ?? []).filter((row) => row.active).map((row) => `${group.name}: ${row.name}`),
    ...group.settings.filter((item) => item.active).map((item) => item.label),
  ]);
  const mode = (preset_mode: string) => marked({ climate: { preset_mode } });
  assert.deepEqual(mode("away"), ["Temperatura zadana: Poza domem", "Wentylatory: Poza domem", "Wilgotność: Zadana – Poza domem"]);
  assert.deepEqual(mode("home"), ["Temperatura zadana: Dom, Wysoki", "Wentylatory: Dom", "Wilgotność: Zadana – Dom"]);
  assert.deepEqual(mode("high"), ["Temperatura zadana: Dom, Wysoki", "Wentylatory: Wysoki", "Wilgotność: Zadana – Wysoki"]);
  assert.deepEqual(mode("fireplace"), ["Wentylatory: Kominek"]);
  assert.deepEqual(marked({ climate: { preset_mode: "high" }, set: { cooker_hood_mode: "on" } }), ["Wentylatory: Okap"]);
  assert.deepEqual(marked({ set: { flexit_bacnet: "off" } }), []);
});

test("a value is moved to the nearest step within the range", () => {
  const fan = number(one("number.flexit_nordic_nawiew_poza_domem"));
  assert.deepEqual([29, 35.4, 200].map((value) => fit(fan, value)), [30, 35, 70]);
  const slope = number(one("number.flexit_nordic_wzrost_wylaczenie"));
  assert.deepEqual([-0.3 - 0.1, -0.1, -0.7000001].map((value) => fit(slope, value)), [-0.4, -0.3, -0.7]);
  const cooling = number(one("number.flexit_nordic_free_cooling_zadana"));
  assert.deepEqual([22.3, 21.7].map((value) => fit(cooling, value)), [22.5, 21.5]);
});

test("every kind of setting is saved with its own service", () => {
  const call = (entity: string, value: number | boolean | string) => {
    const { domain, service, data } = saveCall(one(entity), value);
    return [`${domain}.${service}`, data];
  };
  const { domain, service, data } = saveCall(temperature({ upstreamOnly: true })!, 21.5);
  assert.deepEqual([`${domain}.${service}`, data], ["climate.set_temperature", { entity_id: "climate.flexit_nordic", temperature: 21.5 }]);
  assert.deepEqual(call("number.flexit_nordic_temperatura_dom", 21.5), ["number.set_value", { entity_id: "number.flexit_nordic_temperatura_dom", value: 21.5 }]);
  assert.deepEqual(call("number.flexit_nordic_nawiew_dom", 60), ["number.set_value", { entity_id: "number.flexit_nordic_nawiew_dom", value: 60 }]);
  assert.deepEqual(call("switch.flexit_nordic_free_cooling", false), ["switch.turn_off", { entity_id: "switch.flexit_nordic_free_cooling" }]);
  assert.deepEqual(call("switch.flexit_nordic_free_cooling", true), ["switch.turn_on", { entity_id: "switch.flexit_nordic_free_cooling" }]);
  assert.deepEqual(call("select.flexit_nordic_wzrost", "disabled"), ["select.select_option", { entity_id: "select.flexit_nordic_wzrost", option: "disabled" }]);
});
