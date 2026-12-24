import assert from "node:assert/strict";
import { test } from "node:test";
import { findEntities } from "../src/entities.ts";
import { texts } from "../src/localize.ts";
import { read } from "../src/reading.ts";
import { headline } from "../src/status.ts";
import { DEVICE, fixture, type FixtureOptions } from "./fixture.ts";

function status(options: FixtureOptions = {}) {
  const hass = fixture(options);
  return headline(read(hass, findEntities(hass, DEVICE), {}), texts(hass.locale.language));
}
const plant = (plant_state: string, more: FixtureOptions = {}) =>
  status({ ...more, set: { plant_state, ...more.set } });

test("normal operation is calm and needs no explanation", () => {
  const s = status();
  assert.deepEqual([s.severity, s.title, s.text], ["none", "Normalna praca", undefined]);
});

test("an offline unit says so instead of looking switched off", () => {
  const s = status({ set: { flexit_bacnet: "unavailable", plant_state: "unavailable" } });
  assert.equal(s.severity, "alert");
  assert.equal(s.title, "Brak połączenia z centralą");
});

test("an alarm wins over switched off ventilation", () => {
  const s = plant("alarm_protection", { set: { flexit_bacnet: "off" } });
  assert.deepEqual([s.severity, s.title], ["alert", "Alarm"]);
});

test("switched off ventilation is an alert", () => {
  const s = plant("shutdown", { set: { flexit_bacnet: "off" } });
  assert.deepEqual([s.severity, s.title], ["alert", "Wyłączona"]);
});

test("what the unit does wins over the fireplace mode", () => {
  const s = plant("dehumidification_slope", { climate: { preset_mode: "fireplace" } });
  assert.equal(s.severity, "info");
  assert.equal(s.title, "Osuszanie");
  assert.match(s.text!, /120 min/);
});

for (const [state, severity] of [
  ["emergency_off", "alert"],
  ["frost_water", "alert"],
  ["smoke_extract_supply", "alert"],
  ["shutdown", "warning"],
  ["maintenance_shutdown", "warning"],
  ["startup", "none"],
  ["power_up", "none"],
  ["air_quality_control", "info"],
  ["deicing_fan", "info"],
  ["something_new", "warning"],
] as const) {
  test(`${state} has severity ${severity}`, () => assert.equal(plant(state).severity, severity));
}

test("states that differ only in the reason have one short name", () => {
  const names = (...states: string[]) => [...new Set(states.map((state) => plant(state).title))];
  assert.deepEqual(names("dehumidification_slope", "dehumidification_setpoint"), ["Osuszanie"]);
  assert.deepEqual(names("deicing_exhaust_temperature", "deicing_fan", "deicing_heat_exchanger"), ["Odszranianie"]);
  assert.deepEqual(names("startup", "power_up"), ["Uruchamianie wentylacji"]);
  assert.deepEqual(names("smoke_extract_exhaust", "smoke_extract_supply", "smoke_extract_supply_exhaust"), ["Oddymianie"]);
});

test("a state that the card does not know has the name from Home Assistant", () => {
  const hass = fixture({ set: { plant_state: "something_new" } });
  const { plantState, plantText } = read(hass, findEntities(hass, DEVICE), {});
  assert.equal(plantState, "something_new");
  assert.equal(plant("something_new").title, plantText);
});

test("a state without its own explanation shows only its name", () => {
  const s = plant("shutdown");
  assert.deepEqual([s.title, s.text], ["Wyłączanie", undefined]);
});

test("the fireplace mode shows the remaining time", () => {
  const s = status({ climate: { preset_mode: "fireplace" } });
  assert.deepEqual([s.severity, s.title], ["info", "Kominek, jeszcze 12 min"]);
  assert.match(s.text!, /dym/);
});

test("smoke is mentioned only when the fireplace mode blows in more than it takes out", () => {
  const set = { fireplace_supply_fan_setpoint: "60" };
  assert.equal(status({ climate: { preset_mode: "fireplace" }, set }).text, undefined);
});

test("the cooker hood mode is information", () => {
  const s = status({ climate: { preset_mode: "high" }, set: { cooker_hood_mode: "on" } });
  assert.deepEqual([s.severity, s.title, s.text], ["info", "Okap", undefined]);
});

test("a dirty filter is a separate line", () => {
  const s = plant("free_cooling", { set: { air_filter_polluted: "on" } });
  assert.equal(s.title, "Free cooling");
  assert.equal(s.filter, "Filtry do wymiany");
  assert.equal(status().filter, undefined);
});

test("without the plant state the card does not claim to know the reason", () => {
  const s = status({ upstreamOnly: true });
  assert.deepEqual([s.severity, s.title, s.text], ["none", "Wentylacja pracuje", undefined]);
});

test("units without the plant state still report free cooling and dehumidification", () => {
  const on = (key: string) => status({ set: { plant_state: null, [key]: "on" } });
  assert.deepEqual([on("free_cooling_active").severity, on("free_cooling_active").title], ["info", "Free cooling"]);
  assert.deepEqual([on("dehumidification_by_slope").severity, on("dehumidification_by_slope").title], ["info", "Osuszanie"]);
});

test("the humidity threshold is mentioned only when it is known", () => {
  assert.match(plant("dehumidification_setpoint").text!, /80%/);
  assert.doesNotMatch(plant("dehumidification_setpoint", { set: { humidity_setpoint: null } }).text!, /%/);
});

test("the rotor stands still only when it does", () => {
  assert.match(plant("free_cooling", { set: { heat_exchanger_speed: "0" } }).text!, /Rotor stoi/);
  assert.doesNotMatch(plant("free_cooling").text!, /Rotor/);
  assert.match(plant("free_cooling", { set: { free_cooling_extract_air_setpoint: "21.5" } }).text!, /do 21,5°/);
});

test("no text leaves a placeholder, in any language and with any value missing", () => {
  const states = ["normal_operation", "dehumidification_slope", "dehumidification_setpoint", "free_cooling",
    "deicing_heat_exchanger", "air_quality_control", null];
  const missing: Record<string, null>[] = [{}, { humidity_setpoint: null, dehumidification_max_runtime: null,
    free_cooling_extract_air_setpoint: null, fireplace_ventilation_remaining_duration: null }];
  for (const language of ["pl", "en", "nb"]) {
    for (const plant_state of states) {
      for (const set of missing) {
        for (const preset_mode of ["home", "fireplace", undefined]) {
          const s = status({ language, set: { ...set, plant_state }, climate: { preset_mode } });
          assert.notEqual(s.title, "");
          assert.doesNotMatch(`${s.title} ${s.text ?? ""}`, /[{}]|NaN|null|undefined/);
        }
      }
    }
  }
});

