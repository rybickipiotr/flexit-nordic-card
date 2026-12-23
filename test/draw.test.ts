import assert from "node:assert/strict";
import { test } from "node:test";
import { tempColor } from "../src/draw/colors.ts";
import { drawing } from "../src/draw/index.ts";
import { findEntities } from "../src/entities.ts";
import { levels } from "../src/indicators.ts";
import { texts } from "../src/localize.ts";
import { resolveUnit } from "../src/model.ts";
import { read } from "../src/reading.ts";
import { DEVICE, fixture, type FixtureOptions } from "./fixture.ts";
import { flatten, labels } from "./render.ts";

function draw(options: FixtureOptions = {}) {
  const hass = fixture(options);
  const r = read(hass, findEntities(hass, DEVICE), {});
  const unit = resolveUnit(hass.devices[DEVICE]!);
  return flatten(drawing(unit, { r, x: texts(hass.locale.language), levels: levels(r, {}), tap: () => {} }));
}
const AIR = ["Nawiew", "Wywiew", "Okap", "Czerpnia", "Wyrzutnia"];
const ducts = (markup: string) => labels(markup).map((label) => label.text).filter((text) => AIR.includes(text));
const spins = (markup: string) => [...markup.matchAll(/class="spin fan" style="animation-duration:([\d.]+)s"/g)].map((m) => Number(m[1]));

test("a right-hand unit has the house on the left and the outdoor ducts on the right", () => {
  assert.deepEqual(ducts(draw()), AIR);
});

test("a left-hand unit is the mirror image, with readable labels", () => {
  const markup = draw({ model_id: "S7 SW REL" });
  assert.deepEqual(ducts(markup), [...AIR].reverse());
  const mirrored = markup.slice(markup.indexOf("scale(-1 1)"), markup.indexOf("<!-- labels -->"));
  assert.ok(mirrored.length > 0);
  assert.doesNotMatch(mirrored, /<text/);
});

test("shows the readings", () => {
  const texts = labels(draw()).map((label) => label.text);
  for (const text of ["9,8°", "21,5°", "22,1°", "17,0°", "35%", "1652 rpm", "Rotor 5%", "0 W", "49%", "Filtr 31%"]) {
    assert.ok(texts.includes(text), text);
  }
});

test("the heater is grey, warm or glowing", () => {
  const heater = (electric_heater: string | null, electric_heater_power = "0.0") => {
    const markup = draw({ set: { electric_heater, electric_heater_power } });
    const text = labels(markup).map((label) => label.text);
    return {
      coil: markup.match(/class="coil (ready|heating|off|idle)"/)?.[1],
      glows: markup.includes('class="glow"'),
      text: ["Wyłączona", "0 W", "800 W"].filter((item) => text.includes(item)).join(),
    };
  };
  assert.deepEqual(heater("on"), { coil: "ready", glows: false, text: "0 W" });
  assert.deepEqual(heater("on", "0.8"), { coil: "heating", glows: true, text: "800 W" });
  assert.deepEqual(heater("off"), { coil: "off", glows: false, text: "Wyłączona" });
  assert.deepEqual(heater(null), { coil: "idle", glows: false, text: "0 W" });
  assert.match(draw({ set: { electric_heater: "off" } }), /aria-label="Nagrzewnica Wyłączona"/);
});

test("a fan without a speed sensor shows its percentage and still turns", () => {
  const markup = draw({ set: { supply_air_fan_rpm: null, exhaust_air_fan_rpm: null } });
  assert.doesNotMatch(markup, /rpm|undefined|NaN/);
  assert.equal(spins(markup).length, 2);
});

test("a faster fan turns faster and a stopped fan stands", () => {
  const at = (rpm: string) => spins(draw({ set: { supply_air_fan_rpm: rpm, exhaust_air_fan_rpm: rpm } }));
  assert.ok(at("4000")[0]! < at("1600")[0]!);
  assert.deepEqual(at("0"), []);
});

test("leaves out the parts that the unit does not report", () => {
  const markup = draw({ set: { electric_heater_power: null, heat_exchanger_speed: null, extract_air_humidity: null } });
  assert.doesNotMatch(markup, /Nagrzewnica|class="coil|Rotor|RH/);
  const bare = draw({ set: Object.fromEntries(["outside", "supply", "extract", "exhaust"].map((air) => [`${air}_air_temperature`, null])) });
  assert.doesNotMatch(bare, /undefined|NaN|°/);
});

test("temperatures of still air are dimmed", () => {
  assert.match(draw({ set: { supply_air_fan_control_signal: "0", exhaust_air_fan_control_signal: "0" } }), /class="temps dim"/);
  assert.doesNotMatch(draw(), /class="temps dim"/);
});

test("the names of the parts include their readings, because a screen reader hears nothing else", () => {
  const picture = draw();
  for (const name of ["Nawiew 21,5°", "Czerpnia 9,8°", "Wentylator nawiewu 35%, 1652 rpm", "Nagrzewnica 0 W",
    "Wilgotność wywiewu 49%", "Filtr nawiewu 31%", "Filtr wywiewu", "Rotor 5%"]) {
    assert.ok(picture.replaceAll("\u00a0", " ").includes(`aria-label="${name}"`), name);
  }
});

/** The colour class of the group with this label. */
const tone = (markup: string, label: string) =>
  markup.match(new RegExp(`<g class="tone (\\w+)">(?:(?!</g>).)*>${label}<`, "s"))?.[1];

test("the filter and the humidity have the colours of their indicators", () => {
  const picture = (air_filter_operating_time: string, extract_air_humidity: string) =>
    draw({ set: { air_filter_operating_time, extract_air_humidity } });
  const calm = picture("6032", "49");
  assert.deepEqual([tone(calm, "Filtr 31%"), tone(calm, "RH"), tone(calm, "49%")], ["good", "good", "good"]);
  const close = picture("8160", "55");
  assert.deepEqual([tone(close, "Filtr 7%"), tone(close, "RH"), tone(close, "55%")], ["warning", "warning", "warning"]);
  const over = picture("9000", "78");
  assert.deepEqual([tone(over, "Filtr 0%"), tone(over, "RH"), tone(over, "78%")], ["alert", "alert", "alert"]);
});

test("the drawing does not count the days of the filter", () => {
  assert.doesNotMatch(draw(), /dni|wymień/);
});

test("a filter without a counter shows only its name", () => {
  const picture = draw({ set: { air_filter_operating_time: null } });
  assert.equal(labels(picture).filter((label) => label.text === "Filtr").length, 2);
  assert.doesNotMatch(picture, /undefined|NaN/);
});

test("the air streams have the same names at every width", () => {
  for (const model_id of ["S7 SW RER", "CL4 RER"]) {
    const names = labels(draw({ model_id })).map((label) => label.text);
    for (const name of ["Nawiew", "Wywiew", "Czerpnia", "Wyrzutnia"]) {
      assert.equal(names.filter((text) => text === name).length, 1, `${model_id}: ${name}`);
    }
  }
});

test("a unit without its own drawing gets the neutral one, on the right side", () => {
  const right = draw({ model_id: "CL4 RER" });
  const left = draw({ model_id: "CL4 REL" });
  assert.doesNotMatch(right, /class="cabinet"/);
  const side = (markup: string, text: string) => labels(markup).find((label) => label.text === text)!.x;
  assert.ok(side(right, "Nawiew") < side(right, "Czerpnia"));
  assert.ok(side(left, "Nawiew") > side(left, "Czerpnia"));
});

test("colours go from blue to red and stay within the scale", () => {
  const rgb = (c: number) => tempColor(c).match(/\d+/g)!.map(Number);
  assert.ok(rgb(-5)[2]! > rgb(-5)[0]!);
  assert.ok(rgb(25)[0]! > rgb(25)[2]!);
  assert.equal(tempColor(-40), tempColor(-15));
  assert.equal(tempColor(60), tempColor(28));
});
