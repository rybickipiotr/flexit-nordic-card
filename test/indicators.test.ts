import assert from "node:assert/strict";
import { test } from "node:test";
import { findEntities } from "../src/entities.ts";
import { texts } from "../src/localize.ts";
import { indicators, levels } from "../src/indicators.ts";
import { read } from "../src/reading.ts";
import type { CardConfig } from "../src/types.ts";
import { DEVICE, fixture, type FixtureOptions } from "./fixture.ts";

function bars(options: FixtureOptions = {}, config: CardConfig = {}) {
  const hass = fixture(options);
  hass.states["sensor.plug"] = { entity_id: "sensor.plug", state: "43.1", attributes: { unit_of_measurement: "W" } };
  const list = indicators(read(hass, findEntities(hass, DEVICE), config), config, texts(hass.locale.language));
  // A number and its unit are kept on one line by a no-break space.
  const plain = (text?: string) => text?.replaceAll("\u00a0", " ");
  return Object.fromEntries(list.map((item) => [item.key, { ...item, note: plain(item.note) }]));
}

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
  assert.equal(bars({ language: "en" }).filter!.note, "In use for 251 days 8 hr of 366 days");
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

const humidityAt = (percent: number, config: CardConfig = {}) =>
  bars({ set: { extract_air_humidity: String(percent) } }, config).humidity!;
const humidityTones = (percents: number[], config: CardConfig = {}) => percents.map((percent) => humidityAt(percent, config).tone);

test("the humidity is green from 30 to 50%, yellow from 20 to 60% and red beyond", () => {
  assert.deepEqual(humidityTones([30, 50]), ["good", "good"]);
  assert.deepEqual(humidityTones([20, 29, 51, 60]), Array(4).fill("warning"));
  assert.deepEqual(humidityTones([19, 61]), ["alert", "alert"]);
});

test("the colour of the humidity belongs to the number that is shown", () => {
  const { value, tone } = humidityAt(29.6);
  assert.deepEqual([value, tone], ["30%", "good"]);
  assert.deepEqual([humidityAt(60.4).value, humidityAt(60.4).tone], ["60%", "warning"]);
});

test("the limits of the humidity are options", () => {
  const config = { humidity_alert_below: 30, humidity_warning_below: 40, humidity_warning_above: 60, humidity_alert_above: 70 };
  assert.deepEqual(humidityTones([29, 30, 40, 60, 70, 71], config), ["alert", "warning", "good", "good", "warning", "alert"]);
});

test("one limit of the humidity can be moved past the default of the next one", () => {
  assert.deepEqual(humidityTones([14, 15], { humidity_warning_below: 15 }), ["alert", "good"]);
  assert.deepEqual(humidityTones([34, 35], { humidity_alert_below: 35 }), ["alert", "good"]);
  assert.deepEqual(humidityTones([65, 66], { humidity_warning_above: 65 }), ["good", "alert"]);
  assert.deepEqual(humidityTones([45, 46], { humidity_alert_above: 45 }), ["good", "alert"]);
});

test("the humidity needs no explanation", () => {
  assert.equal(bars().humidity!.note, undefined);
});

test("the efficiency has no colour", () => {
  assert.equal(bars().efficiency!.tone, undefined);
});

test("the drawing gets the same percentages and colours as the indicators", () => {
  const hass = fixture({ set: { air_filter_operating_time: "9000", extract_air_humidity: "55" } });
  const { filter, humidity } = levels(read(hass, findEntities(hass, DEVICE), {}), {});
  assert.deepEqual([filter, humidity], [{ percent: 0, tone: "alert" }, { percent: 55, tone: "warning" }]);
});

test("shows the efficiency that the unit reports and keeps the supply side in the details", () => {
  const { efficiency } = bars();
  assert.equal(efficiency!.name, "Sprawność według centrali");
  assert.equal(efficiency!.value, "41%");
  assert.match(efficiency!.detail!, /95%/);
  assert.match(efficiency!.note!, /Rotor zwalnia/);
});

test("the efficiency is explained only when something limits it", () => {
  assert.equal(bars({ set: { heat_exchanger_speed: "90" } }).efficiency!.note, undefined);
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
