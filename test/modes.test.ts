import assert from "node:assert/strict";
import { test } from "node:test";
import { findEntities } from "../src/entities.ts";
import { activeMode, availableModes, commands, failure } from "../src/modes.ts";
import { read } from "../src/reading.ts";
import type { Mode } from "../src/types.ts";
import { DEVICE, fixture, type FixtureOptions } from "./fixture.ts";

function setup(options: FixtureOptions = {}) {
  const hass = fixture(options);
  const map = findEntities(hass, DEVICE);
  return { r: read(hass, map, {}), map };
}

const preset = (preset_mode: string) => `climate.set_preset_mode ${preset_mode}`;
const HOOD_ON = "switch.turn_on";
const HOOD_OFF = "switch.turn_off";
const FANS_OFF = "climate.set_hvac_mode off";
const FANS_ON = "climate.set_hvac_mode fan_only";

const sequences: [from: Mode, to: Mode, calls: string[]][] = [
  ["home", "home", []],
  ["fireplace", "fireplace", []],
  ["home", "high", [preset("high")]],
  ["fireplace", "away", [preset("away")]],
  ["hood", "away", [HOOD_OFF, preset("away")]],
  ["home", "hood", [HOOD_ON]],
  ["fireplace", "hood", [preset("home"), HOOD_ON]],
  ["hood", "fireplace", [HOOD_OFF, preset("fireplace")]],
  ["home", "off", [FANS_OFF]],
  ["hood", "off", [HOOD_OFF, FANS_OFF]],
  ["fireplace", "off", [preset("home"), FANS_OFF]],
  ["off", "home", [preset("home")]],
  ["off", "hood", [FANS_ON, HOOD_ON]],
  ["off", "fireplace", [FANS_ON, preset("fireplace")]],
];

/** What Home Assistant reports in each mode. */
const REPORTS: Record<Mode, FixtureOptions> = {
  away: { climate: { preset_mode: "away" } },
  home: { climate: { preset_mode: "home" } },
  high: { climate: { preset_mode: "high" } },
  fireplace: { climate: { preset_mode: "fireplace" } },
  hood: { climate: { preset_mode: "high" }, set: { cooker_hood_mode: "on" } },
  off: { climate: { preset_mode: "none" }, set: { flexit_bacnet: "off" } },
};

function names(options: FixtureOptions, to: Mode): string[] {
  const { r, map } = setup(options);
  return commands(r, to, map).map(({ domain, service, data }) => {
    const { entity_id, ...rest } = data;
    assert.equal(entity_id, domain === "switch" ? "switch.flexit_nordic_tryb_okapu" : "climate.flexit_nordic");
    return [`${domain}.${service}`, ...Object.values(rest)].join(" ");
  });
}

for (const [from, to, expected] of sequences) {
  test(`from ${from} to ${to}`, () => assert.deepEqual(names(REPORTS[from], to), expected));
}

test("a cooker hood switch left on is switched off, whatever the mode", () => {
  const off = { climate: { preset_mode: "none" }, set: { flexit_bacnet: "off", cooker_hood_mode: "on" } };
  assert.deepEqual(names(off, "home"), [HOOD_OFF, preset("home")]);
  assert.deepEqual(names(off, "fireplace"), [HOOD_OFF, FANS_ON, preset("fireplace")]);

  const fireplace = { climate: { preset_mode: "fireplace" }, set: { cooker_hood_mode: "on" } };
  assert.deepEqual(names(fireplace, "off"), [HOOD_OFF, preset("home"), FANS_OFF]);
  assert.deepEqual(names(fireplace, "home"), [HOOD_OFF, preset("home")]);
  assert.deepEqual(names(fireplace, "fireplace"), []);
});

test("the fireplace mode is the active one, as in the headline, even with the cooker hood switch on", () => {
  assert.equal(activeMode(setup({ climate: { preset_mode: "fireplace" }, set: { cooker_hood_mode: "on" } }).r), "fireplace");
});

test("a cooker hood switch that does not answer offers no cooker hood mode", () => {
  for (const state of ["unavailable", "unknown"]) {
    const { r } = setup({ set: { cooker_hood_mode: state } });
    assert.ok(!availableModes(r).includes("hood"));
  }
});

test("finds the reason in every kind of error", () => {
  assert.equal(failure(new Error("no answer")), "no answer");
  assert.equal(failure({ code: "home_assistant_error", message: "timed out" }), "timed out");
  assert.equal(failure({ error: { message: "nested" } }), "nested");
  // A lost connection is reported as a bare number.
  for (const error of [3, undefined, null, {}, { message: "" }]) assert.equal(failure(error), undefined);
});

test("the cooker hood hides behind the high preset", () => {
  const { r } = setup({ climate: { preset_mode: "high" }, set: { cooker_hood_mode: "on" } });
  assert.equal(activeMode(r), "hood");
});

test("the active mode comes from the preset, unless the ventilation is off", () => {
  assert.equal(activeMode(setup().r), "away");
  assert.equal(activeMode(setup({ set: { flexit_bacnet: "off" } }).r), "off");
  assert.equal(activeMode(setup({ climate: { preset_mode: "none" } }).r), undefined);
});

test("ventilation that is off is off, even if the cooker hood switch is still on", () => {
  assert.equal(activeMode(setup({ set: { flexit_bacnet: "off", cooker_hood_mode: "on" } }).r), "off");
});

test("offers only the modes that the unit has", () => {
  assert.deepEqual(availableModes(setup().r), ["away", "home", "high", "fireplace", "hood", "off"]);
  const small = setup({ set: { cooker_hood_mode: null }, climate: { preset_modes: ["away", "home"] } });
  assert.deepEqual(availableModes(small.r), ["away", "home", "off"]);
});
