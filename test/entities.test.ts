import assert from "node:assert/strict";
import { test } from "node:test";
import { findEntities, KEYS, pickDevice, suggestion } from "../src/entities.ts";
import { DEVICE, fixture } from "./fixture.ts";

test("finds every entity by translation key, whatever its entity id", () => {
  const map = findEntities(fixture(), DEVICE);
  assert.deepEqual(Object.keys(map).sort(), ["climate", ...Object.keys(KEYS)].sort());
  assert.equal(map.climate, "climate.flexit_nordic");
  assert.equal(map.exhaust, "sensor.flexit_nordic_temperatura_powietrza_wyrzucanego");
  assert.equal(map.fireplaceSupply, "number.flexit_nordic_nawiew_kominek");
});

test("skips entities of other integrations and other devices", () => {
  const hass = fixture({ set: { outside_air_temperature: null } });
  const other = { translation_key: "outside_air_temperature" };
  hass.entities["sensor.a"] = { ...other, entity_id: "sensor.a", platform: "other", device_id: DEVICE };
  hass.entities["sensor.b"] = { ...other, entity_id: "sensor.b", platform: "flexit_bacnet", device_id: "device2" };
  assert.equal(findEntities(hass, DEVICE).outside, undefined);
});

test("does not confuse the humidity setpoint sensor with a number of the same key", () => {
  const hass = fixture({ set: { humidity_setpoint: null } });
  hass.entities["number.x"] = {
    entity_id: "number.x",
    translation_key: "humidity_setpoint",
    platform: "flexit_bacnet",
    device_id: DEVICE,
  };
  assert.equal(findEntities(hass, DEVICE).humiditySetpoint, undefined);
});

test("the entities option replaces a found entity", () => {
  const map = findEntities(fixture(), DEVICE, { outside: "sensor.garden" });
  assert.equal(map.outside, "sensor.garden");
  assert.equal(map.supply, "sensor.flexit_nordic_temperatura_powietrza_nawiewanego");
});

test("a release without the new entities still gives all the others", () => {
  const map = findEntities(fixture({ upstreamOnly: true }), DEVICE);
  assert.equal(map.plantState, undefined);
  assert.equal(map.humidity, "sensor.flexit_nordic_wilgotnosc");
});

test("picks the only unit without configuration", () => {
  assert.equal(pickDevice(fixture(), {}).device?.id, DEVICE);
});

test("asks for a choice when there are several units", () => {
  const hass = fixture();
  hass.devices.device2 = { id: "device2" };
  hass.entities["climate.b"] = { entity_id: "climate.b", platform: "flexit_bacnet", device_id: "device2" };
  assert.deepEqual(pickDevice(hass, {}), { error: "several" });
  assert.equal(pickDevice(hass, { device_id: "device2" }).device?.id, "device2");
});

test("reports a missing unit", () => {
  const empty = { ...fixture(), entities: {} };
  assert.deepEqual(pickDevice(empty, {}), { error: "none" });
  assert.deepEqual(pickDevice(fixture(), { device_id: "gone" }), { error: "missing" });
});

test("the card picker suggests the card for what the card shows of a unit, and for nothing else", () => {
  const hass = fixture();
  const card = { config: { type: "custom:flexit-nordic-card" } };
  assert.deepEqual(suggestion(hass, "climate.flexit_nordic"), card);
  const { supply, filterDirty } = findEntities(hass, DEVICE);
  assert.deepEqual(suggestion(hass, supply!), card);
  assert.deepEqual(suggestion(hass, filterDirty!), card);
  // A setting of the unit that is only behind the button.
  assert.equal(suggestion(hass, "number.flexit_nordic_nawiew_dom"), null);
  hass.entities["climate.other"] = { entity_id: "climate.other", platform: "generic_thermostat", device_id: "other" };
  assert.equal(suggestion(hass, "climate.other"), null);
  assert.equal(suggestion(hass, "light.missing"), null);
});

test("with several units the suggested card is for the unit of the entity", () => {
  const hass = fixture();
  hass.devices.second = { id: "second" };
  hass.entities["climate.second"] = { entity_id: "climate.second", platform: "flexit_bacnet", device_id: "second" };
  assert.deepEqual(suggestion(hass, "climate.second"), { config: { type: "custom:flexit-nordic-card", device_id: "second" } });
  assert.deepEqual(suggestion(hass, "climate.flexit_nordic"), { config: { type: "custom:flexit-nordic-card", device_id: DEVICE } });
});
