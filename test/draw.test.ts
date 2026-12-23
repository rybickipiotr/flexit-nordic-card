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

const MODELS = ["S2", "S3", "S4", "S7 SW", "KS3", "W4", "WH4", "WH4 XL", "CL2", "CL3", "CL4", "L6 SW"];
const streams = ["Nawiew", "Wywiew", "Czerpnia", "Wyrzutnia"];
const names = (markup: string) => labels(markup).map((label) => label.text);

test("the air streams have the same names at every width and in every drawing", () => {
  for (const model_id of [...MODELS, "899999"]) {
    const found = names(draw({ model_id }));
    for (const name of streams) assert.equal(found.filter((text) => text === name).length, 1, `${model_id}: ${name}`);
  }
});

test("the ducts of the house and of the outside are on the sides that the manuals show", () => {
  const order = (model_id: string) => names(draw({ model_id })).filter((text) => streams.includes(text));
  assert.deepEqual(order("KS3 RER"), ["Wyrzutnia", "Wywiew", "Nawiew", "Czerpnia"]);
  assert.deepEqual(order("KS3 REL"), ["Czerpnia", "Nawiew", "Wywiew", "Wyrzutnia"]);
  assert.deepEqual(order("WH4 XL"), ["Wywiew", "Nawiew", "Czerpnia", "Wyrzutnia"]);
  for (const [model, left, right] of [
    ["CL4 RER", ["Nawiew", "Wywiew"], ["Czerpnia", "Wyrzutnia"]],
    ["CL4 REL", ["Czerpnia", "Wyrzutnia"], ["Nawiew", "Wywiew"]],
    ["L6 SW", ["Nawiew", "Wywiew"], ["Czerpnia", "Wyrzutnia"]],
  ] as const) {
    const found = order(model);
    assert.deepEqual([found.slice(0, 2).sort(), found.slice(2).sort()], [[...left], [...right]], model);
  }
});

/** Height of a label on the drawing. */
const y = (markup: string, text: string) =>
  Number(markup.match(new RegExp(`<text[^>]*\\sy="?([\\d.]+)"?[^>]*>${text}<`))![1]);

test("the streams cross in the rotor of a ceiling unit and go straight through an attic unit", () => {
  const [ceiling, attic] = [draw({ model_id: "CL3 RER" }), draw({ model_id: "L6 SW" })];
  for (const picture of [ceiling, attic]) assert.ok(y(picture, "Wywiew") < y(picture, "Nawiew"));
  assert.ok(y(ceiling, "Czerpnia") < y(ceiling, "Wyrzutnia"));
  assert.ok(y(attic, "Wyrzutnia") < y(attic, "Czerpnia"));
});

test("every model of the integration has its own drawing, and only an unknown one the general diagram", () => {
  const cabinet = (model_id: string) => /class="cabinet"/.test(draw({ model_id }));
  for (const model of MODELS) assert.ok(cabinet(model), model);
  assert.ok(!cabinet("899999"));
});

test("every drawing shows every reading and has the names for a screen reader", () => {
  for (const model_id of ["S7 SW RER", "KS3 RER", "KS3 REL", "WH4", "CL4 RER", "CL4 REL", "L6 SW"]) {
    const picture = draw({ model_id });
    for (const text of ["9,8°", "21,5°", "22,1°", "17,0°", "35%", "1652 rpm", "Rotor 5%", "0 W", "49%", "Filtr 31%", "Filtr"]) {
      assert.ok(names(picture).includes(text), `${model_id}: ${text}`);
    }
    for (const name of ["Nawiew 21,5°", "Czerpnia 9,8°", "Wentylator nawiewu 35%, 1652 rpm", "Wentylator wywiewu 35%, 1652 rpm",
      "Nagrzewnica 0 W", "Wilgotność wywiewu 49%", "Filtr nawiewu 31%", "Filtr wywiewu", "Rotor 5%"]) {
      assert.ok(picture.replaceAll("\u00a0", " ").includes(`aria-label="${name}"`), `${model_id}: ${name}`);
    }
    assert.equal(spins(picture).length, 2, model_id);
  }
});

test("no drawing breaks when the unit reports nothing", () => {
  const set = Object.fromEntries(["outside_air_temperature", "supply_air_temperature", "extract_air_temperature", "exhaust_air_temperature",
    "supply_air_fan_control_signal", "supply_air_fan_rpm", "exhaust_air_fan_control_signal", "exhaust_air_fan_rpm", "heat_exchanger_speed",
    "electric_heater_power", "extract_air_humidity", "air_filter_operating_time"].map((key) => [key, null]));
  for (const model_id of ["S7 SW RER", "KS3 REL", "WH4", "CL4 RER", "L6 SW", "899999"]) {
    const picture = draw({ model_id, set });
    assert.doesNotMatch(picture, /undefined|NaN|°|rpm|%<|class="coil|class="display"/, model_id);
  }
});

test("a mirrored drawing has no mirrored text", () => {
  for (const model_id of ["KS3 REL", "CL4 REL"]) {
    const picture = draw({ model_id });
    const mirrored = picture.slice(picture.indexOf("scale(-1 1)"), picture.indexOf("<!-- labels -->"));
    assert.ok(mirrored.length > 0);
    assert.doesNotMatch(mirrored, /<text/, model_id);
  }
});

test("colours go from blue to red and stay within the scale", () => {
  const rgb = (c: number) => tempColor(c).match(/\d+/g)!.map(Number);
  assert.ok(rgb(-5)[2]! > rgb(-5)[0]!);
  assert.ok(rgb(25)[0]! > rgb(25)[2]!);
  assert.equal(tempColor(-40), tempColor(-15));
  assert.equal(tempColor(60), tempColor(28));
});
