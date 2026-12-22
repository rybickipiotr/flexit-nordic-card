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

/** The filter after so many hours; its period of 12 months is 8784 h, which is 366 days. */
const filterAfter = (hours: number, config: CardConfig = {}) =>
  bars({ set: { air_filter_operating_time: String(hours) } }, config).filter!;
const daysLeft = (days: number, config: CardConfig = {}) => filterAfter(8784 - days * 24, config);

test("shows how much of the filter is left", () => {
  const { filter } = bars();
  assert.equal(filter!.value, "31%");
  assert.equal(Math.round(filter!.percent!), 31);
});

test("shows the time in use in days and hours", () => {
  assert.equal(bars().filter!.note, "Używany 251 dni 8 godz. z 366 dni");
  assert.equal(filterAfter(27).note, "Używany 1 dzień 3 godz. z 366 dni");
  assert.equal(filterAfter(5).note, "Używany 5 godz. z 366 dni");
  assert.equal(filterAfter(0).note, "Używany 0 godz. z 366 dni");
  assert.equal(filterAfter(47.8).note, "Używany 2 dni z 366 dni");
  assert.equal(bars({ language: "en" }).filter!.note, "In use for 251 days 8 h of 366 days");
});

test("the filter period is an option", () => {
  const { filter } = bars({}, { filter_months: 9 });
  assert.equal(filter!.value, "8%");
  assert.match(filter!.note!, /z 274 dni 12 godz\.$/);
});

test("a new filter is full and a used one empty, like a battery", () => {
  assert.deepEqual([0, 4392, 8784].map((hours) => filterAfter(hours).value), ["100%", "50%", "0%"]);
  assert.deepEqual([0, 4392, 8784].map((hours) => filterAfter(hours).percent), [100, 50, 0]);
});

test("an overdue filter stays empty and says that it is overdue", () => {
  const filter = filterAfter(9000);
  assert.equal(filter.value, "0%");
  assert.equal(filter.percent, 0);
  assert.equal(filter.note, "Po terminie: używany 375 dni z 366 dni");
});

test("the filter is green above 30 days, yellow until the end and red after it", () => {
  const tones = [31, 30.1, 30, 1, 0.5, 0, -0.5].map((days) => daysLeft(days).tone);
  assert.deepEqual(tones, ["good", "good", "warning", "warning", "warning", "alert", "alert"]);
});

test("the days at which the filter changes its colour are options", () => {
  const config = { filter_warning_days: 60, filter_alert_days: 7 };
  assert.deepEqual([61, 60, 8, 7].map((days) => daysLeft(days, config).tone), ["good", "warning", "warning", "alert"]);
  assert.equal(daysLeft(5, config).value, "1%");
  assert.equal(daysLeft(1, { filter_warning_days: 0 }).tone, "good");
});

test("only the filter has a colour", () => {
  const { humidity, efficiency } = bars();
  assert.deepEqual([humidity!.tone, efficiency!.tone], [undefined, undefined]);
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
  for (const config of [{}, { power_entity: "" }, { power_entity: null }]) {
    assert.equal(bars({}, config as CardConfig).power, undefined);
  }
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
