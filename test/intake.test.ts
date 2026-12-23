import assert from "node:assert/strict";
import { test } from "node:test";
import { intake } from "../src/intake.ts";
import { texts } from "../src/localize.ts";
import type { CardConfig } from "../src/types.ts";
import { fixture } from "./fixture.ts";

function show(config: CardConfig, state = "on", attributes: Record<string, unknown> = {}) {
  const hass = fixture();
  const id = config.intake_entity;
  if (id && state !== "") hass.states[id] = { entity_id: id, state, attributes };
  hass.formatEntityState = (_, value) => `[${value}]`;
  return intake(hass, config, texts("pl"));
}
const names = (...args: Parameters<typeof show>) => show(...args)!.positions.map(({ state, name, active }) => `${state} ${name}${active ? " *" : ""}`);
const SWITCH = { intake_entity: "switch.damper" };
const NAMED = { ...SWITCH, intake_positions: [{ state: "on", name: "Ściana" }, { state: "off", name: "Rura w ziemi" }] };

test("without an entity there is no intake", () => {
  assert.equal(show({}), undefined);
  assert.equal(show({ intake_name: "Zawór", intake_positions: [{ state: "on", name: "Ściana" }] }), undefined);
});

test("the user names the valve and its positions, and puts them in order", () => {
  assert.equal(show(NAMED)!.name, "Źródło powietrza");
  assert.equal(show({ ...NAMED, intake_name: "Zawór" })!.name, "Zawór");
  assert.deepEqual(names(NAMED), ["on Ściana *", "off Rura w ziemi"]);
  assert.deepEqual(names(NAMED, "off"), ["on Ściana", "off Rura w ziemi *"]);
  assert.equal(show(NAMED, "off")!.value, "Rura w ziemi");
});

test("without names the positions are called as in Home Assistant", () => {
  assert.deepEqual(names(SWITCH), ["on [on] *", "off [off]"]);
  assert.deepEqual(names({ ...SWITCH, intake_positions: [{ state: "off" }, { state: "on", name: "Ściana" }] }), ["off [off]", "on Ściana *"]);
  assert.deepEqual(names({ ...SWITCH, intake_positions: [] }), ["on [on] *", "off [off]"]);
});

test("each kind of a valve is moved with its own service", () => {
  const call = (id: string, state: string) => {
    const { domain, service, data } = show({ intake_entity: id }, "x", { options: ["wall", "ground"] })!.positions.find((item) => item.state === state)!.call!;
    assert.equal(data.entity_id, id);
    return [domain, service, data.option].filter(Boolean).join(" ");
  };
  assert.equal(call("switch.a", "on"), "switch turn_on");
  assert.equal(call("input_boolean.a", "off"), "input_boolean turn_off");
  assert.equal(call("select.a", "ground"), "select select_option ground");
  assert.equal(call("input_select.a", "wall"), "input_select select_option wall");
  assert.equal(call("cover.a", "open"), "cover open_cover");
  assert.equal(call("cover.a", "closed"), "cover close_cover");
  assert.equal(call("valve.a", "open"), "valve open_valve");
  assert.equal(call("valve.a", "closed"), "valve close_valve");
});

test("a sensor only tells the position", () => {
  const { positions, value } = show({ intake_entity: "binary_sensor.a", intake_positions: [{ state: "on", name: "Ściana" }] })!;
  assert.deepEqual([value, positions], ["Ściana", []]);
  assert.equal(show({ intake_entity: "sensor.a" }, "moving")!.value, "[moving]");
});

test("a position that the valve does not have cannot be chosen", () => {
  assert.deepEqual(names({ ...SWITCH, intake_positions: [{ state: "on", name: "A" }, { state: "ground", name: "B" }] }), ["on A *"]);
  // An item that is being typed in the editor.
  assert.deepEqual(names({ ...SWITCH, intake_positions: [{ name: "A" }, null, { state: "off", name: "" }] as never }), ["off [off]"]);
});

test("on and off without quotes in YAML are still on and off", () => {
  assert.deepEqual(names({ ...SWITCH, intake_positions: [{ state: true, name: "A" }, { state: false, name: "B" }] as never }), ["on A *", "off B"]);
  assert.deepEqual(names({ intake_entity: "select.a", intake_positions: [{ state: 1, name: "A" }] as never }, "1", { options: ["1", "2"] }), ["1 A *"]);
});

test("a valve that does not answer or does not exist has no position to choose", () => {
  for (const state of ["unavailable", "unknown", ""]) {
    const found = show(NAMED, state)!;
    assert.equal(found.ready, false, state);
    assert.ok(found.positions.every(({ active }) => !active));
    assert.equal(found.value, state ? `[${state}]` : "–");
  }
  assert.equal(show(NAMED)!.ready, true);
});
