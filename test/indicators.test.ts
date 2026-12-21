import assert from "node:assert/strict";
import { test } from "node:test";
import { findEntities } from "../src/entities.ts";
import { texts } from "../src/i18n.ts";
import { filterDays, indicators } from "../src/indicators.ts";
import { read } from "../src/reading.ts";
import type { CardConfig } from "../src/types.ts";
import { DEVICE, fixture, type FixtureOptions } from "./fixture.ts";

function bars(options: FixtureOptions = {}, config: CardConfig = {}) {
  const hass = fixture(options);
  hass.states["sensor.plug"] = { entity_id: "sensor.plug", state: "43.1", attributes: { unit_of_measurement: "W" } };
  const list = indicators(read(hass, findEntities(hass, DEVICE), config), config, texts(hass.locale.language));
  return Object.fromEntries(list.map((item) => [item.key, item]));
}

test("counts the days to the next filter change", () => {
  assert.equal(filterDays(6032, 12), 114);
  assert.equal(filterDays(8800, 12), -1);
});

test("shows the filter as days left", () => {
  const { filter } = bars();
  assert.equal(filter!.value, "114 dni");
  assert.equal(Math.round(filter!.percent!), 69);
  assert.match(filter!.note!, /6032 z 8784 godzin/);
  assert.equal(bars({ set: { air_filter_operating_time: "8750" } }).filter!.value, "1 dzień");
});

test("the filter period is an option", () => {
  assert.equal(bars({}, { filter_months: 9 }).filter!.value, "23 dni");
});

test("an overdue filter says so instead of showing a negative number", () => {
  const { filter } = bars({ set: { air_filter_operating_time: "9000" } });
  assert.equal(filter!.value, "po terminie");
  assert.equal(filter!.percent, 100);
  assert.match(filter!.note!, /9000 z 8784/);
});

test("marks the humidity threshold only while the unit uses it", () => {
  const { humidity } = bars();
  assert.deepEqual([humidity!.value, humidity!.percent, humidity!.mark], ["49%", 49, 80]);
  assert.match(humidity!.note!, /80%/);
  const off = bars({ set: { dehumidification_setpoint_control: "off" } }).humidity!;
  assert.deepEqual([off.mark, off.note], [undefined, undefined]);
});

test("shows the efficiency that the unit reports and keeps the supply side in the details", () => {
  const { efficiency } = bars();
  assert.equal(efficiency!.name, "Sprawność według centrali");
  assert.equal(efficiency!.value, "41%");
  assert.match(efficiency!.detail!, /95%/);
  assert.match(efficiency!.note!, /Rotor zwalnia/);
});

test("a rotor that stands still is not explained as one that slows down", () => {
  assert.equal(bars({ set: { heat_exchanger_speed: "0" } }).efficiency!.note, "Rotor stoi");
});

for (const [why, set, note] of [
  ["it is almost as warm outside as inside", { outside_air_temperature: "20.0" }, /na zewnątrz/i],
  ["the fans stand still", { supply_air_fan_control_signal: "0", exhaust_air_fan_control_signal: "0" }, /wentylatory stoją/i],
  ["the heater runs", { electric_heater_power: "0.4" }, /nagrzewnica/i],
] as const) {
  test(`has no efficiency when ${why}`, () => {
    const { efficiency } = bars({ set });
    assert.deepEqual([efficiency!.value, efficiency!.percent, efficiency!.detail], ["–", undefined, undefined]);
    assert.match(efficiency!.note!, note);
  });
}

test("the efficiency threshold of 3 K does not depend on the unit", () => {
  const hass = fixture();
  const map = findEntities(hass, DEVICE);
  for (const [key, state] of [["outside", "68.0"], ["extract", "71.6"]] as const) {
    hass.states[map[key]!] = { entity_id: map[key]!, state, attributes: { unit_of_measurement: "°F" } };
  }
  const list = indicators(read(hass, map, {}), {}, texts("en"));
  assert.equal(list.find((item) => item.key === "efficiency")!.value, "–");
});

test("shows the power only when its entity is configured", () => {
  assert.equal(bars().power, undefined);
  assert.equal(bars({}, { power_entity: "sensor.plug" }).power!.value, "43 W");
});

test("leaves out what the unit does not report", () => {
  const set = { extract_air_humidity: null, heat_exchanger_efficiency: "unavailable", air_filter_operating_time: null };
  assert.deepEqual(Object.keys(bars({ set })), []);
});

test("formats large power in kilowatts", () => {
  assert.equal(texts("pl").watts(999), "999 W");
  assert.equal(texts("pl").watts(1250), "1,25 kW");
});
