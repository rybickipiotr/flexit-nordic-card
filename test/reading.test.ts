import assert from "node:assert/strict";
import { test } from "node:test";
import { findEntities } from "../src/entities.ts";
import { read } from "../src/reading.ts";
import type { CardConfig, EntityState } from "../src/types.ts";
import { DEVICE, fixture, type FixtureOptions } from "./fixture.ts";

function reading(options: FixtureOptions = {}, config: CardConfig = {}, extra: EntityState[] = []) {
  const hass = fixture(options);
  for (const state of extra) hass.states[state.entity_id] = state;
  return read(hass, findEntities(hass, DEVICE), config);
}

test("reads the unit as it is", () => {
  const r = reading();
  assert.equal(r.online, true);
  assert.equal(r.off, false);
  assert.equal(r.preset, "away");
  assert.deepEqual(r.temps.outside, { c: 9.8, value: 9.8 });
  assert.deepEqual(r.supplyFan, { percent: 35, rpm: 1652 });
  assert.equal(r.rotor, 5);
  assert.equal(r.humidity, 49);
  assert.equal(r.filterHours, 6032);
  assert.equal(r.filterPeriod, 8784);
  assert.equal(r.plantState, "normal_operation");
  assert.equal(r.plantText, "Normalna praca");
  assert.deepEqual(r.fireplaceFans, { supply: 80, extract: 70 });
  assert.equal(r.still, false);
});

test("keeps the unit of Home Assistant for display and Celsius for calculations", () => {
  const hass = fixture();
  const map = findEntities(hass, DEVICE);
  hass.states[map.outside!] = {
    entity_id: map.outside!,
    state: "49.6",
    attributes: { unit_of_measurement: "°F" },
  };
  const { outside } = read(hass, map, {}).temps;
  assert.equal(outside?.value, 49.6);
  assert.ok(Math.abs(outside!.c - 9.78) < 0.01);
});

test("gives power in watts, whatever the unit of the entity", () => {
  assert.equal(reading({ set: { electric_heater_power: "0.8" } }).heaterW, 800);
  const meter = (state: string, unit: string) =>
    reading({}, { power_entity: "sensor.plug" }, [
      { entity_id: "sensor.plug", state, attributes: { unit_of_measurement: unit } },
    ]).powerW;
  assert.equal(meter("43.1", "W"), 43.1);
  assert.equal(meter("0.0431", "kW"), 43.1);
});

test("tells a heater that may heat from one that heats and one that is switched off", () => {
  const heater = (electric_heater: string | null, electric_heater_power: string | null, flexit_bacnet = "fan_only") =>
    reading({ set: { electric_heater, electric_heater_power, flexit_bacnet } }).heater;
  assert.equal(heater("on", "0.0"), "ready");
  assert.equal(heater("on", "0.8"), "heating");
  assert.equal(heater("off", "0.0"), "off");
  // It cannot heat while the whole unit is off.
  assert.equal(heater("on", "0.0", "off"), "idle");
  // Without an answer from the switch nothing can be said about it.
  assert.equal(heater(null, "0.0"), "idle");
  assert.equal(heater("unavailable", "0.0"), "idle");
  assert.equal(heater(null, "0.8"), "heating");
  assert.equal(heater("on", null), undefined);
});

test("an unavailable or missing value is absent, never zero", () => {
  const r = reading({
    set: {
      supply_air_temperature: "unavailable",
      extract_air_humidity: "unknown",
      supply_air_fan_rpm: null,
      heat_exchanger_speed: null,
      electric_heater_power: null,
    },
  });
  assert.equal(r.temps.supply, undefined);
  assert.equal(r.humidity, undefined);
  assert.deepEqual(r.supplyFan, { percent: 35, rpm: undefined });
  assert.equal(r.rotor, undefined);
  assert.equal(r.heaterW, undefined);
});

test("is offline when the climate entity is unavailable", () => {
  assert.equal(reading({ set: { flexit_bacnet: "unavailable" } }).online, false);
});

test("has the humidity threshold only while the unit uses it", () => {
  assert.equal(reading().humiditySetpoint, 80);
  assert.equal(reading({ set: { dehumidification_setpoint_control: "off" } }).humiditySetpoint, undefined);
});

test("has the remaining fireplace time only in fireplace mode", () => {
  assert.equal(reading().fireplaceMinutes, undefined);
  assert.equal(reading({ climate: { preset_mode: "fireplace" } }).fireplaceMinutes, 12);
});

test("air stands still only when both fans report zero", () => {
  const stopped = { supply_air_fan_control_signal: "0", exhaust_air_fan_control_signal: "0" };
  assert.equal(reading({ set: stopped }).still, true);
  assert.equal(reading({ set: { ...stopped, exhaust_air_fan_control_signal: "40" } }).still, false);
  assert.equal(reading({ set: { ...stopped, exhaust_air_fan_control_signal: null } }).still, false);
});

test("reads the switches and the mode", () => {
  const r = reading({ set: { cooker_hood_mode: "on", air_filter_polluted: "on", flexit_bacnet: "off" } });
  assert.equal(r.hood, true);
  assert.equal(r.filterDirty, true);
  assert.equal(r.off, true);
});
