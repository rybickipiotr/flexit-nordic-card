import assert from "node:assert/strict";
import { test } from "node:test";
import { findEntities } from "../src/entities.ts";
import { texts } from "../src/localize.ts";
import { read } from "../src/reading.ts";
import { fit, saveCall, settings, type NumberControl, type Setting } from "../src/settings.ts";
import { DEVICE, fixture, type FixtureOptions } from "./fixture.ts";

function groups(options: FixtureOptions = {}, change?: (hass: ReturnType<typeof fixture>) => void) {
  const hass = fixture(options);
  change?.(hass);
  return settings(hass, DEVICE, read(hass, findEntities(hass, DEVICE), {}), texts(hass.locale.language));
}
const all = (...args: Parameters<typeof groups>) => groups(...args).flatMap((group) => group.settings);
const one = (entity: string, ...args: Parameters<typeof groups>) => all(...args).find((item) => item.entity === entity)!;
const number = (setting: Setting) => setting.control as NumberControl;

test("groups every setting of the unit once", () => {
  const list = groups();
  assert.deepEqual(list.map((group) => [group.name, group.settings.length]), [
    ["Temperatura", 1],
    ["Wentylatory", 10],
    ["Kominek", 1],
    ["Wilgotność", 6],
    ["Szybki wzrost wilgotności", 4],
    ["Free cooling", 5],
    ["Nagrzewnica", 1],
  ]);
  const entities = list.flatMap((group) => group.settings.map((item) => item.entity));
  assert.equal(new Set(entities).size, 28);
});

test("the cooker hood mode is a mode and not a setting", () => {
  assert.equal(one("switch.flexit_nordic_tryb_okapu"), undefined);
});

test("a unit without some of the settings has only the rest", () => {
  assert.deepEqual(groups({ upstreamOnly: true }).map((group) => group.name), ["Temperatura", "Wentylatory", "Kominek", "Nagrzewnica"]);
  assert.equal(one("switch.flexit_nordic_grzejnik", { set: { electric_heater: "unavailable" } }), undefined);
  assert.equal(one("number.flexit_nordic_nawiew_dom", { set: { home_supply_fan_setpoint: "unknown" } }), undefined);
});

test("nothing can be set while the unit is offline", () => {
  const offline = Object.fromEntries(Object.values(fixture().entities).map((entity) => [entity.translation_key!, "unavailable"]));
  assert.deepEqual(groups({ set: offline }), []);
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

test("the temperature names its mode only when it is certain which one the integration would change", () => {
  const name = (preset_mode: string, hood = "off") =>
    one("climate.flexit_nordic", { climate: { preset_mode }, set: { cooker_hood_mode: hood } }).name;
  assert.deepEqual([name("away"), name("home")], ["Zadana – Poza domem", "Zadana – Dom"]);
  for (const other of [name("high"), name("fireplace"), name("none"), name("high", "on"), name("home", "on")]) assert.equal(other, "Zadana");
});

test("the temperature of another mode is another setting", () => {
  const id = (preset_mode: string) => one("climate.flexit_nordic", { climate: { preset_mode } }).id;
  assert.notEqual(id("away"), id("home"));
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
  assert.deepEqual(call("climate.flexit_nordic", 21.5), ["climate.set_temperature", { entity_id: "climate.flexit_nordic", temperature: 21.5 }]);
  assert.deepEqual(call("number.flexit_nordic_nawiew_dom", 60), ["number.set_value", { entity_id: "number.flexit_nordic_nawiew_dom", value: 60 }]);
  assert.deepEqual(call("switch.flexit_nordic_free_cooling", false), ["switch.turn_off", { entity_id: "switch.flexit_nordic_free_cooling" }]);
  assert.deepEqual(call("switch.flexit_nordic_free_cooling", true), ["switch.turn_on", { entity_id: "switch.flexit_nordic_free_cooling" }]);
  assert.deepEqual(call("select.flexit_nordic_wzrost", "disabled"), ["select.select_option", { entity_id: "select.flexit_nordic_wzrost", option: "disabled" }]);
});
