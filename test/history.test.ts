import assert from "node:assert/strict";
import { test } from "node:test";
import { at, axis, clock, cover, hours, line, percentAxis, power, roundUp, spans, type Raw } from "../src/history.ts";
import type { Hass } from "../src/types.ts";

const START = Date.UTC(2026, 11, 22, 15, 0);
const MINUTE = 60_000;
const END = START + 24 * 60 * MINUTE;
/** States with their time in minutes after the start, as Home Assistant sends them. */
const raw = (...states: [minute: number, state: string][]): Raw =>
  states.map(([minute, s]) => ({ s, lu: (START + minute * MINUTE) / 1000 }));
const minutes = (points: { t: number; v: number }[]) => points.map(({ t, v }) => [(t - START) / MINUTE, v]);

test("a value that did not change for hours is a flat line, not a slope to the next one", () => {
  const [part] = line(raw([0, "20"], [180, "10"], [181, "9"]), START, START + 182 * MINUTE);
  assert.deepEqual(minutes(part!), [[0, 20], [179, 20], [180, 10], [181, 9], [182, 9]]);
});

test("the last value goes on to the end and the first starts at the edge", () => {
  const [part] = line(raw([-30, "20"], [2, "21"]), START, END);
  assert.deepEqual(minutes(part!), [[0, 20], [2, 21], [1440, 21]]);
});

test("the line breaks where the unit did not answer", () => {
  const parts = line(raw([0, "20"], [1, "21"], [2, "unavailable"], [10, "unknown"], [12, "19"]), START, START + 13 * MINUTE);
  assert.deepEqual(parts.map(minutes), [[[0, 20], [1, 21], [2, 21]], [[12, 19], [13, 19]]]);
  assert.equal(at(parts, START + 1.5 * MINUTE), 21);
  assert.equal(at(parts, START + 5 * MINUTE), undefined);
  assert.equal(at(parts, START + 12.5 * MINUTE), 19);
});

test("no history is an empty line", () => {
  assert.deepEqual(line(undefined, START, END), []);
  assert.deepEqual(line(raw([0, "unavailable"]), START, END), []);
  assert.equal(at([], START), undefined);
});

test("the states of the unit become spans, without the time when it did not answer", () => {
  const found = spans(raw([0, "normal_operation"], [5, "normal_operation"], [60, "free_cooling"], [90, "unavailable"], [100, "normal_operation"]),
    START, START + 120 * MINUTE);
  assert.deepEqual(found.map(({ state, from, to }) => [state, (from - START) / MINUTE, (to - START) / MINUTE]), [
    ["normal_operation", 0, 60], ["free_cooling", 60, 90], ["normal_operation", 100, 120],
  ]);
  assert.deepEqual(spans(undefined, START, END), []);
});

test("the axis has a few round numbers and does not blow up small changes", () => {
  assert.deepEqual(axis(9.8, 22.4), { from: 5, to: 25, ticks: [5, 10, 15, 20, 25] });
  assert.deepEqual(axis(-14.2, 23), { from: -20, to: 30, ticks: [-20, -10, 0, 10, 20, 30] });
  for (const [low, high] of [[21, 21.3], [-3, 4], [0, 0], [40, 75], [-40, 86]] as const) {
    const { from, to, ticks } = axis(low, high);
    assert.ok(from <= low && to >= high && to - from >= 10, `${low}…${high}: ${from}…${to}`);
    assert.ok(ticks.length >= 3 && ticks.length <= 6, `${low}…${high}: ${ticks}`);
  }
});

test("the axis of a percentage follows the values, but not below 0 or above 100", () => {
  assert.deepEqual(percentAxis(43.1, 47.9), { from: 40, to: 55, ticks: [40, 45, 50, 55] });
  assert.deepEqual(percentAxis(44, 78), { from: 40, to: 80, ticks: [40, 50, 60, 70, 80] });
  assert.deepEqual(percentAxis(97, 100), { from: 90, to: 100, ticks: [90, 95, 100] });
  assert.deepEqual(percentAxis(0, 2), { from: 0, to: 10, ticks: [0, 5, 10] });
});

test("a unit that is switched off is not in normal operation, whatever it reports", () => {
  // An S7 reports a shutdown for a minute and then normal operation, with both fans at rest.
  const plant = spans(raw([0, "normal_operation"], [60, "shutdown"], [61, "normal_operation"], [90, "alarm_protection"], [95, "normal_operation"], [110, "startup"]), START, START + 120 * MINUTE);
  const off = spans(raw([0, "fan_only"], [60, "off"], [109, "fan_only"]), START, START + 120 * MINUTE).filter(({ state }) => state === "off");
  const found = (cut: typeof off) => cover(plant, cut, (state) => state === "alarm_protection")
    .map(({ state, from, to }) => [state, (from - START) / MINUTE, (to - START) / MINUTE]);
  assert.deepEqual(found(off), [["normal_operation", 0, 60], ["off", 60, 90], ["alarm_protection", 90, 95], ["off", 95, 109], ["normal_operation", 109, 110], ["startup", 110, 120]]);
  assert.equal(found([]).length, plant.length);
});

test("the power of the heater holds until the next value and is in watts", () => {
  const states = raw([0, "0.0"], [60, "1.5"], [70, "0.194"], [71, "0.0"], [90, "unavailable"], [100, "0.0"]);
  const minute = ({ from, to, w }: { from: number; to: number; w: number }) => [(from - START) / MINUTE, (to - START) / MINUTE, w];
  assert.deepEqual(power(states, START, START + 120 * MINUTE, "kW").map(minute), [
    [0, 60, 0], [60, 70, 1500], [70, 71, 194], [71, 90, 0], [100, 120, 0],
  ]);
  assert.deepEqual(power(raw([0, "750"]), START, START + MINUTE, "W").map(minute), [[0, 1, 750]]);
  assert.deepEqual(power(raw([0, "?"]), START, END, "kW"), []);
  assert.deepEqual(power(undefined, START, END, "kW"), []);
});

test("the scale of the power ends with a round number", () => {
  for (const [w, top] of [[1500, 1500], [1501, 2000], [1250, 1500], [194, 200], [0.6, 1], [9000, 10000], [2100, 3000]] as const) assert.equal(roundUp(w), top);
});

const hass = (locale: object, time_zone = "Europe/Warsaw") =>
  ({ locale: { language: "pl", ...locale }, config: { time_zone } }) as unknown as Hass;

test("the hours follow the clock of the user", () => {
  const labels = (locale: object, zone?: string) => {
    const time = clock(hass(locale, zone));
    return hours(START, END, time).map((t) => time.format(t).replaceAll("\u202f", " "));
  };
  assert.deepEqual(labels({ time_zone: "server" }), ["18:00", "00:00", "06:00", "12:00"]);
  assert.deepEqual(labels({ language: "en-US", time_zone: "server" }), ["6:00 PM", "12:00 AM", "6:00 AM", "12:00 PM"]);
  assert.deepEqual(labels({ language: "en-US", time_zone: "server", time_format: "24" }), ["18:00", "00:00", "06:00", "12:00"]);
  assert.deepEqual(labels({ time_zone: "server", time_format: "12" }, "UTC").length, 4);
  // Half an hour off the whole hours of UTC.
  assert.deepEqual(labels({ time_zone: "server" }, "Asia/Kolkata"), ["00:00", "06:00", "12:00", "18:00"]);
});

test("without a server time zone the clock of the browser is used", () => {
  const local = new Intl.DateTimeFormat("pl", { hour: "2-digit", minute: "2-digit" }).format(START);
  assert.equal(clock(hass({ time_zone: "local" }, "Asia/Tokyo")).format(START), local);
  assert.equal(clock({ locale: { language: "pl" } } as Hass).format(START), local);
});
