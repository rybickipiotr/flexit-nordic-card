import assert from "node:assert/strict";
import { test } from "node:test";
import { findEntities } from "../src/entities.ts";
import { activeMode, availableModes, commands } from "../src/modes.ts";
import { read } from "../src/reading.ts";
import type { Mode } from "../src/types.ts";
import { DEVICE, fixture, type FixtureOptions } from "./fixture.ts";

function setup(options: FixtureOptions = {}) {
  const hass = fixture(options);
  const map = findEntities(hass, DEVICE);
  return { r: read(hass, map, {}), map };
}
const { map } = setup();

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

for (const [from, to, expected] of sequences) {
  test(`from ${from} to ${to}`, () => {
    const calls = commands(from, to, map).map(({ domain, service, data }) => {
      const { entity_id, ...rest } = data;
      assert.equal(entity_id, domain === "switch" ? "switch.flexit_nordic_tryb_okapu" : "climate.flexit_nordic");
      return [`${domain}.${service}`, ...Object.values(rest)].join(" ");
    });
    assert.deepEqual(calls, expected);
  });
}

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
  assert.deepEqual(availableModes(setup().r, map), ["away", "home", "high", "fireplace", "hood", "off"]);
  const small = setup({ set: { cooker_hood_mode: null }, climate: { preset_modes: ["away", "home"] } });
  assert.deepEqual(availableModes(small.r, small.map), ["away", "home", "off"]);
});
