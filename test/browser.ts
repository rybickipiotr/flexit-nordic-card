/** Renders the card in Chromium and checks what unit tests cannot see. Screenshots go to shots/. */
import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";
import { after, before, test } from "node:test";
import { chromium, type Browser, type Page } from "playwright-core";
import type { Show } from "../dev/mock.ts";
import type { FixtureOptions } from "./fixture.ts";

declare const preview: {
  calls: string[];
  scenes: string[];
  failAt: number;
  asked: Record<string, unknown>[];
  history: "day" | "warm" | "stopped" | "nothing" | "error";
  show(options: Show): Promise<HTMLElement>;
  update(options: FixtureOptions, others?: Record<string, string>): Promise<void>;
};

let browser: Browser;
let page: Page;
const errors: string[] = [];

before(async () => {
  await mkdir("shots", { recursive: true });
  browser = await chromium.launch();
  page = await browser.newPage({ viewport: { width: 1240, height: 2200 } });
  page.setDefaultTimeout(3000);
  page.on("pageerror", (error) => errors.push(error.message));
  page.on("console", (message) => {
    if (["error", "warning"].includes(message.type())) errors.push(message.text());
  });
  // In the morning, so that no label of the hours comes or goes while the tests move the clock.
  await page.clock.install({ time: new Date(2026, 2, 10, 8, 30) });
  await page.goto(new URL("../dev/index.html", import.meta.url).href);
});
after(async () => {
  await browser?.close();
  assert.deepEqual(errors, []);
});

const show = (options: Show = {}) => page.evaluate(async (o) => void (await preview.show(o)), options);
const report = (options: FixtureOptions) => page.evaluate((o) => preview.update(o), options);
const HOME = { climate: { preset_mode: "home" } };
const calls = () => page.evaluate(() => [...preview.calls]);
const card = () => page.locator("flexit-nordic-card");
const text = () => card().locator("ha-card").innerText();
const button = (name: string | RegExp) => card().getByRole("button", { name });

/** Runs in the page: everything that is wrong with the layout of the card. */
function layoutProblems(): string[] {
  const root = document.querySelector("flexit-nordic-card")!.shadowRoot!;
  const problems: string[] = [];
  const frame = root.querySelector("ha-card")!.getBoundingClientRect();
  const drawing = root.querySelector("svg")?.getBoundingClientRect();
  const labels = [...root.querySelectorAll<SVGTextElement>("svg text")]
    .map((label) => ({
      text: label.textContent!.trim(),
      box: label.getBoundingClientRect(),
      size: Number.parseFloat(getComputedStyle(label).fontSize) * (drawing!.width / label.ownerSVGElement!.viewBox.baseVal.width),
    }))
    .filter(({ text, box }) => text && box.width);
  labels.forEach(({ text, box, size }, i) => {
    if (size < 10) problems.push(`"${text}" is only ${size.toFixed(1)} px high`);
    if (box.left < drawing!.left - 1 || box.right > drawing!.right + 1 || box.top < drawing!.top - 1) {
      problems.push(`"${text}" sticks out of the drawing`);
    }
    for (const other of labels.slice(i + 1)) {
      const wide = Math.min(box.right, other.box.right) - Math.max(box.left, other.box.left);
      const high = Math.min(box.bottom, other.box.bottom) - Math.max(box.top, other.box.top);
      // Line boxes are taller than the glyphs, so a small vertical overlap is fine.
      if (wide > 0.5 && high > box.height * 0.3) problems.push(`"${text}" overlaps "${other.text}"`);
    }
  });
  for (const element of root.querySelectorAll<HTMLElement>("ha-card *:not(svg *)")) {
    const box = element.getBoundingClientRect();
    if (box.width && (box.left < frame.left - 1 || box.right > frame.right + 1)) {
      problems.push(`<${element.localName} class="${element.className}"> sticks out of the card`);
    }
    if ((["button", "input", "legend"].includes(element.localName) || element.matches(".fans span")) && element.scrollWidth > element.clientWidth + 1) {
      problems.push(`the text of ${element.localName} "${element.ariaLabel ?? element.textContent!.trim()}" is cut`);
    }
  }
  const inner = root.querySelector("flexit-nordic-card-chart")?.shadowRoot;
  for (const element of inner?.querySelectorAll<HTMLElement>("section *:not(svg *, .strip *)") ?? []) {
    const box = element.getBoundingClientRect();
    if (box.width && (box.left < frame.left || box.right > frame.right)) problems.push(`chart: ${element.className || element.textContent} sticks out`);
    if (element.localName === "button" && element.scrollWidth > element.clientWidth + 1) problems.push(`chart: ${element.textContent} is cut`);
  }
  for (const list of [".hours span", ".tick span"]) {
    const boxes = [...(inner?.querySelectorAll(list) ?? [])].map((item) => item.getBoundingClientRect());
    boxes.forEach((a, i) => boxes.slice(i + 1).forEach((b) => {
      if (a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom) problems.push(`chart: ${list} overlap`);
    }));
  }
  const text = root.querySelector("ha-card")!.textContent! + (inner?.querySelector("section")?.textContent ?? "");
  if (/undefined|NaN|null|\{\w+\}/.test(text)) problems.push(`broken text: ${text}`);
  return problems;
}

for (const width of [320, 420, 1200]) {
  for (const language of ["pl", "en"]) {
    test(`nothing overlaps at ${width} px in ${language}`, async () => {
      const problems: string[] = [];
      for (const scene of await page.evaluate(() => preview.scenes)) {
        for (const model of ["S7 SW RER", "S7 SW REL", "KS3 RER", "KS3 REL", "WH4", "CL4 RER", "CL4 REL", "L6 SW", "899999"]) {
          await show({ scene, model, language, width });
          problems.push(...(await page.evaluate(layoutProblems)).map((problem) => `${scene}, ${model}: ${problem}`));
        }
      }
      assert.deepEqual(problems, []);
    });
  }
}

for (const width of [320, 420, 760, 1200]) {
  test(`nothing overlaps in the settings at ${width} px`, async () => {
    const problems: string[] = [];
    for (const [language, name, theme] of [["pl", "Ustawienia", "dark"], ["en", "Settings", "light"]] as const) {
      // The longest values that the unit accepts.
      await show({ width, language, theme });
      await report({ language, set: { dehumidification_slope_switch_off: "-10.0", dehumidification_slope_on_delay: "3600" } });
      await button(name).click();
      problems.push(...(await page.evaluate(layoutProblems)).map((problem) => `${language}: ${problem}`));
      const small = await card().locator(".settings").locator("button, select").evaluateAll((list) =>
        list.filter((item) => item.getBoundingClientRect().height < 32 || item.getBoundingClientRect().width < 40).map((item) => item.ariaLabel));
      assert.deepEqual(small, [], "too small to tap");
      await card().screenshot({ path: `shots/settings-${width}-${language}.png` });
    }
    assert.deepEqual(problems, []);
  });
}

const INTAKE = {
  intake_entity: "switch.damper",
  intake_positions: [{ state: "on", name: "Ściana" }, { state: "off", name: "Rura w ziemi" }],
};
const damper = (state: string) => page.evaluate((s) => preview.update({}, { "switch.damper": s }), state);

test("the source of the air is chosen like a mode", async () => {
  await show(INTAKE);
  assert.match(await text(), /Źródło powietrza\s+Ściana\s+Rura w ziemi/);
  const [wall, ground] = [button("Ściana"), button("Rura w ziemi")];
  const pressed = async () => [await wall.getAttribute("aria-pressed"), await ground.getAttribute("aria-pressed")];
  assert.deepEqual(await pressed(), ["true", "false"]);
  await wall.click();
  assert.deepEqual(await calls(), []);
  await ground.click();
  assert.deepEqual(await calls(), ["switch turn_off"]);
  assert.deepEqual(await pressed(), ["false", "true"]);
  assert.match((await ground.getAttribute("class"))!, /waiting/);
  await damper("off");
  assert.doesNotMatch((await ground.getAttribute("class")) ?? "", /waiting/);
  assert.deepEqual(await pressed(), ["false", "true"]);
  // It was moved with a button on the wall.
  await damper("on");
  assert.deepEqual(await pressed(), ["true", "false"]);
});

test("the card tells when the source of the air did not change", async () => {
  await show(INTAKE);
  await button("Rura w ziemi").click();
  await page.clock.fastForward(131_000);
  assert.match(await card().getByRole("alert").innerText(), /Źródło powietrza/);
  assert.equal(await button("Ściana").getAttribute("aria-pressed"), "true");
  // It moved after all.
  await damper("off");
  assert.equal(await card().getByRole("alert").count(), 0);
  await page.evaluate(() => { preview.failAt = 1; });
  await show(INTAKE);
  await button("Rura w ziemi").click();
  assert.match(await card().getByRole("alert").innerText(), /Źródło powietrza.*no answer/);
  await page.evaluate(() => { preview.failAt = 0; });
});

test("the source of the air is optional, and only shown on a card without buttons", async () => {
  await show();
  assert.doesNotMatch(await text(), /Źródło powietrza/);
  await show({ ...INTAKE, read_only: true });
  assert.match(await text(), /Źródło powietrza\s+Ściana/);
  assert.doesNotMatch(await text(), /Rura w ziemi/);
  await show({ ...INTAKE, intake_entity: "switch.nothing" });
  assert.ok(await button("Ściana").isDisabled());
  await show({ ...INTAKE, scene: "offline" });
  assert.ok(await button("Ściana").isEnabled());
  await assert.rejects(show({ ...INTAKE, intake_positions: "on" as never }), /intake_positions must be a list/);
});

test("long names of the source of the air fit", async () => {
  for (const width of [320, 420, 1200]) {
    await show({ ...INTAKE, width, intake_name: "Skąd centrala bierze powietrze z zewnątrz", intake_positions: [
      { state: "on", name: "Czerpnia ze ściany od strony ogrodu" }, { state: "off", name: "Gruntowywymiennikciepła" },
    ] });
    assert.deepEqual(await page.evaluate(layoutProblems), []);
  }
});

test("the label of a heater that is switched off stays clear of the rotor", async () => {
  for (const width of [320, 420, 1200]) {
    for (const model of ["S7 SW RER", "S7 SW REL"]) {
      await show({ width, model, scene: "heater_off" });
      const gap = await card().evaluate((element) => {
        const root = element.shadowRoot!;
        const label = [...root.querySelectorAll("svg text")]
          .find((item) => item.textContent!.startsWith("Wył") && item.getBoundingClientRect().width > 0)!.getBoundingClientRect();
        const rotor = root.querySelector(".rotor")!.getBoundingClientRect();
        return Math.max(rotor.left - label.right, label.left - rotor.right);
      });
      assert.ok(gap >= 4, `${width} px, ${model}: ${gap.toFixed(1)} px`);
    }
  }
});

test("the name of the unit is above the middle of the drawing", async () => {
  for (const width of [320, 1200]) {
    await show({ width });
    const off = await card().evaluate((element) => {
      const text = document.createRange();
      text.selectNodeContents(element.shadowRoot!.querySelector("h2")!);
      const middle = ({ left, width }: DOMRect) => left + width / 2;
      return Math.abs(middle(text.getBoundingClientRect()) - middle(element.shadowRoot!.querySelector("svg")!.getBoundingClientRect()));
    });
    assert.ok(off <= 1, `${width} px: ${off} px from the middle`);
  }
});

test("takes screenshots", async () => {
  const shots: [string, Show][] = [
    ...(await page.evaluate(() => preview.scenes)).map((scene): [string, Show] => [scene, { scene }]),
    ["left-light", { scene: "shower", model: "S7 SW REL", theme: "light", language: "en" }],
    ["neutral", { model: "899999" }],
    ["ceiling", { model: "CL4 RER" }],
    ["attic", { model: "L6 SW" }],
    ["kitchen", { model: "KS3 RER" }],
    ["heatpump", { model: "WH4" }],
    ["phone", { width: 380, scene: "deicing" }],
    ["phone-heater-off", { width: 320, scene: "heater_off", model: "S7 SW REL" }],
    ["phone-light", { width: 320, theme: "light", language: "en", scene: "fireplace" }],
  ];
  for (const [name, options] of shots) {
    await show(options);
    await card().screenshot({ path: `shots/${name}.png` });
  }
});

test("an offline unit shows only that it is offline", async () => {
  await show({ scene: "offline" });
  assert.match(await text(), /Brak połączenia z centralą/);
  assert.equal(await button("Dom").count(), 0);
});

test("says which text is the state and which are the modes to choose from", async () => {
  await show();
  assert.match(await text(), /^Stan\s+Normalna praca$/m);
  assert.equal(await card().getByRole("heading", { name: "Tryb", exact: true }).count(), 1);
  const names = await card().locator(".modes button").allInnerTexts();
  assert.deepEqual(names, ["Poza domem", "Dom", "Wysoki", "Kominek", "Okap", "Wyłącz"]);
  await show({ scene: "shower" });
  assert.match(await text(), /^Stan: Osuszanie$/m);
});

test("changes the mode with one tap", async () => {
  await show();
  await button(/^Dom/).click();
  assert.deepEqual(await calls(), ["climate set_preset_mode home"]);
  assert.equal(await button(/^Dom/).getAttribute("aria-pressed"), "true");
});

test("a tap on the active mode does nothing", async () => {
  await show();
  await button(/^Poza domem/).click();
  assert.deepEqual(await calls(), []);
});

test("switching off needs a confirmation", async () => {
  await show();
  await button("Wyłącz").click();
  assert.deepEqual(await calls(), []);
  await button("Anuluj").click();
  assert.equal(await button("Wyłącz wentylację").count(), 0);
  await button("Wyłącz").click();
  await button("Wyłącz wentylację").click();
  assert.deepEqual(await calls(), ["climate set_hvac_mode off"]);
});

test("a failed command stops the sequence, says so and returns to the real mode", async () => {
  await show({ scene: "fireplace" });
  await page.evaluate(() => { preview.failAt = 1; });
  await button(/^Okap/).click();
  await card().getByRole("alert").waitFor();
  await page.evaluate(() => { preview.failAt = 0; });
  assert.deepEqual(await calls(), ["climate set_preset_mode home"]);
  assert.match(await card().getByRole("alert").innerText(), /Nie udało się.*no answer/);
  assert.equal(await button(/^Kominek/).getAttribute("aria-pressed"), "true");
});

test("a failure in the middle stops the rest", async () => {
  await show({ scene: "fireplace" });
  await page.evaluate(() => { preview.failAt = 2; });
  await button(/^Wyłącz/).click();
  await button("Wyłącz wentylację").click();
  await card().getByRole("alert").waitFor();
  await page.evaluate(() => { preview.failAt = 0; });
  assert.deepEqual(await calls(), ["climate set_preset_mode home", "climate set_hvac_mode off"]);
  // The first command did work, and Home Assistant says so a moment later.
  await report(HOME);
  assert.equal(await card().getByRole("alert").count(), 1);
  assert.equal(await button(/^Dom/).getAttribute("aria-pressed"), "true");
});

test("until the unit confirms a change, no other can be started", async () => {
  await show();
  await button("Wyłącz").click();
  await button("Wyłącz wentylację").click();
  assert.match(await text(), /Czekam na potwierdzenie/);
  for (const mode of [/^Dom/, /^Kominek/, /^Okap/, /^Wyłącz/]) assert.ok(await button(mode).isDisabled());

  await report({ climate: { preset_mode: "none" }, set: { flexit_bacnet: "off" } });
  assert.doesNotMatch(await text(), /Czekam na potwierdzenie/);
  assert.equal(await button(/^Wyłącz/).getAttribute("aria-pressed"), "true");
  await button(/^Dom/).click();
  assert.deepEqual(await calls(), ["climate set_hvac_mode off", "climate set_preset_mode home"]);
});

test("without a confirmation the card says so and unlocks, also after leaving the view", async () => {
  await show();
  await button(/^Dom/).click();
  await page.evaluate(() => {
    const main = document.querySelector("main")!;
    const element = main.firstChild!;
    element.remove();
    main.append(element);
  });
  await page.clock.fastForward(131_000);
  assert.match(await card().getByRole("alert").innerText(), /nie potwierdziła/);
  assert.ok(await button(/^Dom/).isEnabled());
  assert.equal(await button(/^Poza domem/).getAttribute("aria-pressed"), "true");

  await report(HOME);
  assert.equal(await card().getByRole("alert").count(), 0);
});

test("a forgotten question about switching off goes away", async () => {
  await show();
  await button("Wyłącz").click();
  await page.clock.fastForward(31_000);
  assert.equal(await button("Wyłącz wentylację").count(), 0);

  await button("Wyłącz").click();
  await report(HOME);
  assert.equal(await button("Wyłącz wentylację").count(), 0);
  assert.deepEqual(await calls(), []);
});

test("read_only hides the controls and hide removes a section", async () => {
  await show({ read_only: true });
  assert.equal(await button(/^Dom/).count(), 0);
  await show({ hide: ["drawing", "indicators"] });
  assert.equal(await card().getByRole("region", { name: "Przekrój centrali wentylacyjnej" }).count(), 0);
  assert.doesNotMatch(await text(), /Wilgotność wywiewu/);
  assert.equal(await button(/^Dom/).count(), 1);
});

const open = async (options: Show = {}) => {
  await show(options);
  await button("Ustawienia").click();
};
const field = (name: string) => card().getByRole("spinbutton", { name, exact: true });
const FAN = "Wentylatory: Dom, Nawiew";
const fan = (home_supply_fan_setpoint: string) => report({ set: { home_supply_fan_setpoint } });

test("the settings are folded until they are wanted", async () => {
  await show();
  assert.equal(await field(FAN).count(), 0);
  await button("Ustawienia").click();
  assert.equal(await button("Ustawienia").getAttribute("aria-expanded"), "true");
  assert.equal(await card().getByRole("spinbutton").count(), 26);
  assert.equal(await card().getByRole("switch").count(), 3);
  assert.equal(await card().getByRole("combobox").count(), 1);
  await button("Ustawienia").click();
  assert.equal(await field(FAN).count(), 0);
});

for (const width of [320, 1200]) {
  test(`the headings of the settings stand out at ${width} px`, async () => {
    await open({ width });
    const groups = await card().locator("fieldset").evaluateAll((list) =>
      list.map((group) => {
        const heading = group.querySelector("legend")!;
        const text = document.createRange();
        text.selectNodeContents(heading);
        const middle = ({ left, width }: DOMRect) => left + width / 2;
        const line = getComputedStyle(heading, "::before");
        const size = (element: Element) => parseFloat(getComputedStyle(element).fontSize);
        return {
          name: heading.textContent!.trim(),
          off: Math.abs(middle(text.getBoundingClientRect()) - middle(group.getBoundingClientRect())),
          larger: size(heading) / size(group.querySelector(".setting > span, .mode")!),
          weight: Number(getComputedStyle(heading).fontWeight),
          line: parseFloat(line.width) * parseFloat(line.height),
        };
      }),
    );
    assert.equal(groups.length, 7);
    for (const { name, off, larger, weight, line } of groups) {
      assert.ok(off <= 1, `"${name}" is ${off} px from the middle`);
      assert.ok(larger >= 1.25 && weight >= 600, `"${name}" looks like a setting: ${larger}, ${weight}`);
      assert.ok(line >= 16, `"${name}" has no line next to it`);
    }
  });
}

test("the status of an offline unit cannot be hidden", async () => {
  await show({ scene: "offline", hide: ["status"] });
  assert.match(await text(), /Brak połączenia z centralą/);
});

test("Home Assistant gets the form of the editor in the language of the page", async () => {
  const labels = await page.evaluate(() => {
    const { getConfigForm } = customElements.get("flexit-nordic-card") as unknown as {
      getConfigForm(): { schema: { name: string }[]; computeLabel(field: object): string };
    };
    return ["pl", "en"].map((language) => {
      document.documentElement.lang = language;
      const { schema, computeLabel } = getConfigForm();
      return computeLabel(schema[0]!);
    });
  });
  assert.deepEqual(labels, ["Centrala", "Unit"]);
});

test("Home Assistant can ask which entities the card is for", async () => {
  await show();
  const suggested = await page.evaluate(() => {
    const { hass } = document.querySelector("flexit-nordic-card") as HTMLElement & { hass: { entities: object } };
    const [card] = (window as unknown as { customCards: { type: string; getEntitySuggestion(hass: object, id: string): unknown }[] }).customCards;
    return [card!.type, card!.getEntitySuggestion(hass, "climate.flexit_nordic"), card!.getEntitySuggestion(hass, "switch.damper")];
  });
  assert.deepEqual(suggested, ["flexit-nordic-card", { config: { type: "custom:flexit-nordic-card" } }, null]);
});

test("show_settings and read_only remove the settings with their button", async () => {
  for (const options of [{ show_settings: false }, { hide: ["settings"] }, { read_only: true }, { scene: "offline" }] satisfies Show[]) {
    await show(options);
    assert.equal(await button("Ustawienia").count(), 0);
  }
  await show({ show_settings: true });
  assert.equal(await button("Ustawienia").count(), 1);
  const refused = await show({ show_settings: "false" } as unknown as Show).then(() => "accepted", (error: Error) => error.message);
  assert.match(refused, /show_settings must be true or false/);
});

test("three taps are one change, and the value stays until the unit reports it", async () => {
  await open();
  for (let i = 0; i < 3; i++) await button(`Więcej: ${FAN}`).click();
  assert.equal(await field(FAN).inputValue(), "73");
  assert.deepEqual(await calls(), []);
  await page.clock.fastForward(1_100);
  assert.deepEqual(await calls(), ["number set_value 73"]);
  await fan("70");
  assert.equal(await field(FAN).inputValue(), "73");
  await fan("73");
  assert.equal(await card().locator(".waiting").count(), 0);
  await fan("71");
  assert.equal(await field(FAN).inputValue(), "71");
});

test("a typed value is kept within the range of the unit", async () => {
  await open();
  await field(FAN).fill("250");
  await field(FAN).press("Enter");
  assert.equal(await field(FAN).inputValue(), "100");
  assert.ok(await button(`Więcej: ${FAN}`).isDisabled());
  await page.clock.fastForward(1_100);
  assert.deepEqual(await calls(), ["number set_value 100"]);
});

test("an empty field returns to the real value and nothing is sent", async () => {
  await open();
  await field(FAN).fill("");
  await field(FAN).press("Enter");
  assert.equal(await field(FAN).inputValue(), "70");
  await page.clock.fastForward(1_100);
  assert.deepEqual(await calls(), []);
});

test("what is being typed is not lost when Home Assistant reports something", async () => {
  await open();
  await field(FAN).fill("8");
  await report({ set: { extract_air_humidity: "51" } });
  assert.equal(await field(FAN).inputValue(), "8");
});

test("a switch, a list and the temperature are saved", async () => {
  await open();
  await card().getByRole("switch", { name: "Free cooling: Chłodzenie w razie potrzeby" }).click();
  await page.clock.fastForward(10);
  await card().getByRole("combobox").selectOption("room_max");
  await page.clock.fastForward(10);
  await button("Mniej: Temperatura zadana: Dom, Wysoki").click();
  await page.clock.fastForward(1_100);
  assert.deepEqual(await calls(), ["switch turn_off", "select select_option room_max", "number set_value 22.5"]);
});

const TARGET = "Temperatura zadana: Poza domem";
const middle = async (name: string) => {
  const { y, height } = (await card().getByText(name, { exact: true }).first().boundingBox())!;
  return y + height / 2;
};

for (const width of [320, 760, 1200]) {
  test(`the temperature is between the status and the modes at ${width} px, in one row with its buttons`, async () => {
    await show({ width });
    assert.equal(await field(TARGET).inputValue(), "22.0");
    const row = await middle("Temperatura zadana");
    assert.ok((await middle("Stan")) < row && row < (await middle("Tryb")));
    for (const name of [`Mniej: ${TARGET}`, `Więcej: ${TARGET}`]) {
      const box = (await button(name).boundingBox())!;
      assert.ok(Math.abs(box.y + box.height / 2 - row) <= 1 && box.width >= 44 && box.height >= 44, JSON.stringify(box));
    }
  });
}

test("the temperature is set without the settings, also through the climate entity", async () => {
  for (const [options, call] of [[{}, "number set_value 21"], [{ show_settings: false }, "number set_value 21"], [{ scene: "upstream" }, "climate set_temperature 21"]] as const) {
    await show(options);
    await button(`Mniej: ${TARGET}`).click();
    await button(`Mniej: ${TARGET}`).click();
    await page.clock.fastForward(1_100);
    assert.deepEqual(await calls(), [call]);
  }
});

test("both places show the temperature that was asked for", async () => {
  await open();
  assert.equal(await field(TARGET).count(), 2);
  await button(`Więcej: ${TARGET}`).first().click();
  for (const input of await field(TARGET).all()) assert.equal(await input.inputValue(), "22.5");
  await page.clock.fastForward(1_100);
  assert.deepEqual(await calls(), ["number set_value 22.5"]);
});

test("a temperature that could not be set says so below it", async () => {
  await show();
  await page.evaluate(() => { preview.failAt = 1; });
  await button(`Więcej: ${TARGET}`).click();
  await page.clock.fastForward(1_100);
  await card().getByRole("alert").waitFor();
  await page.evaluate(() => { preview.failAt = 0; });
  assert.equal(await card().getByRole("alert").count(), 1);
  const alert = (await card().getByRole("alert").boundingBox())!.y;
  assert.ok((await middle("Temperatura zadana")) < alert && alert < (await middle("Tryb")));
  assert.equal(await field(TARGET).inputValue(), "22.0");
});

test("read_only shows the temperature without buttons, and it can be hidden", async () => {
  await show({ read_only: true });
  assert.match(await text(), /Temperatura zadana\s+22,0 °C/);
  assert.equal(await card().getByRole("spinbutton").count(), 0);
  await show({ hide: ["temperature"] });
  assert.doesNotMatch(await text(), /Temperatura zadana/);
  await show({ scene: "offline" });
  assert.doesNotMatch(await text(), /Temperatura zadana/);
});

for (const theme of ["dark", "light"]) {
  test(`the settings of the present mode stand out in the ${theme} theme`, async () => {
    await open({ theme });
    const marked = () => card().locator(".settings .active").evaluateAll((list) => list.map((item) => item.querySelector("span")!.textContent));
    assert.deepEqual(await marked(), ["Poza domem", "Poza domem", "Zadana – Poza domem"]);
    const [on, off] = await card().locator(".settings .setting:has(span)").evaluateAll((list) => list.slice(0, 2).map((item) => getComputedStyle(item).backgroundColor));
    assert.notEqual(on, off);
    await report({ ...HOME });
    assert.deepEqual(await marked(), ["Dom, Wysoki", "Dom", "Zadana – Dom"]);
  });
}

test("a setting that could not be changed says so and returns to the real value", async () => {
  await open();
  await page.evaluate(() => { preview.failAt = 1; });
  await card().getByRole("combobox").selectOption("disabled");
  await page.clock.fastForward(10);
  await card().getByRole("alert").waitFor();
  await page.evaluate(() => { preview.failAt = 0; });
  assert.match(await card().getByRole("alert").innerText(), /„Szybki wzrost wilgotności: Osuszanie według”: no answer/);
  assert.equal(await card().getByRole("combobox").inputValue(), "extract_air");

  await button(`Mniej: ${FAN}`).click();
  assert.equal(await card().getByRole("alert").count(), 0);
  await page.clock.fastForward(1_100);
  await page.clock.fastForward(131_000);
  assert.match(await card().getByRole("alert").innerText(), /nie potwierdziła zmiany „Wentylatory: Dom, Nawiew”/);
  assert.equal(await field(FAN).inputValue(), "70");
});

test("a change is sent also when the user leaves the view at once", async () => {
  await open();
  await button(`Więcej: ${FAN}`).click();
  await page.evaluate(() => document.querySelector("flexit-nordic-card")!.remove());
  await page.clock.fastForward(1_100);
  assert.deepEqual(await calls(), ["number set_value 71"]);
});

test("a value that is still being typed when the user leaves the view is not sent", async () => {
  await open();
  await field(FAN).click();
  await page.keyboard.press("ControlOrMeta+a");
  await page.keyboard.type("8");
  await page.evaluate(() => document.querySelector("flexit-nordic-card")!.remove());
  await page.clock.fastForward(1_100);
  assert.deepEqual(await calls(), []);
});

/** Runs in the page: the colours of an indicator and of its labels on the drawing, and their contrast with what is behind them. */
function colours({ name, label }: { name: string; label: string }) {
  const root = document.querySelector("flexit-nordic-card")!.shadowRoot!;
  const context = document.createElement("canvas").getContext("2d", { willReadFrequently: true })!;
  // Some colours are half transparent, so each one is painted over the card.
  const behind = getComputedStyle(root.querySelector("ha-card")!).backgroundColor;
  const rgb = (color: string) => {
    for (const layer of [behind, color]) {
      context.fillStyle = layer;
      context.fillRect(0, 0, 1, 1);
    }
    return [...context.getImageData(0, 0, 1, 1).data].slice(0, 3);
  };
  const light = (color: string) => {
    const [r, g, b] = rgb(color).map((v) => (v / 255 <= 0.04045 ? v / 255 / 12.92 : ((v / 255 + 0.055) / 1.055) ** 2.4));
    return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!;
  };
  const row = [...root.querySelectorAll(".indicator")].find((item) => item.querySelector("span")!.textContent === name)!;
  const contrast = (color: string, background: string) => {
    const [low, high] = [light(background), light(color)].sort((a, b) => a - b);
    return (high! + 0.05) / (low! + 0.05);
  };
  const texts = [...row.querySelectorAll(".row span, .row b, small")].map((item) => getComputedStyle(item).color);
  const labels = [...root.querySelectorAll(`svg [aria-label^="${label}"] .tone text`)].map((item) => getComputedStyle(item).fill);
  // The lightest thing behind a label is the inside of the cabinet.
  const inside = getComputedStyle(root.host).getPropertyValue("--fnc-inside");
  return {
    bar: rgb(getComputedStyle(row.querySelector(".bar i, .scale .on")!).backgroundColor),
    track: rgb(getComputedStyle(row.querySelector(".bar, .scale")!).backgroundColor),
    outline: rgb(getComputedStyle(row.querySelector(".bar, .scale")!).boxShadow.match(/^\w+\([^)]*\)/)?.[0] ?? "transparent"),
    texts: texts.map(rgb),
    labels: labels.map(rgb),
    contrast: Math.min(...texts.map((color) => contrast(color, behind)), ...labels.map((color) => contrast(color, inside))),
  };
}

const hue = ([r, g, b]: number[]) => (r! > 1.4 * g! ? "red" : g! > 1.2 * r! ? "green" : r! > 1.5 * b! ? "yellow" : "none");

for (const { key, name, label, values } of [
  // 114, 26 and -9 days left.
  { key: "air_filter_operating_time", name: "Filtr", label: "Filtr nawiewu", values: { green: "6032", yellow: "8160", red: "9000" } },
  { key: "extract_air_humidity", name: "Wilgotność wywiewu", label: "Wilgotność wywiewu", values: { green: "49", yellow: "55", red: "66" } },
  { key: "extract_air_humidity", name: "Wilgotność wywiewu", label: "Wilgotność wywiewu", values: { green: "30", yellow: "25", red: "15" } },
]) {
  test(`"${name}" is green, yellow or red (${Object.values(values)}), also on the drawing, and readable in both themes`, async () => {
    for (const theme of ["dark", "light"]) {
      for (const [expected, value] of Object.entries(values)) {
        await show({ theme });
        await report({ set: { [key]: value } });
        const { bar, track, outline, texts, labels, contrast } = await page.evaluate(colours, { name, label });
        const where = `${theme}, ${value}`;
        // The bar of an overdue filter must look empty, so only its outline shows the colour.
        assert.deepEqual([track, outline].map(hue), ["none", key.includes("filter") && expected === "red" ? "red" : "none"], `${where}: ${track} | ${outline}`);
        assert.deepEqual([bar, ...texts].map(hue), Array(texts.length + 1).fill(expected), `${where}: ${[bar, ...texts].join(" | ")}`);
        assert.deepEqual(labels.map(hue), Array(2).fill(expected), `${where}: ${labels.join(" | ")}`);
        assert.ok(contrast >= 4.5, `${where}: contrast ${contrast.toFixed(1)}`);
        await card().screenshot({ path: `shots/${key}-${value}-${theme}.png` });
      }
    }
  });
}

for (const width of [320, 1200]) {
  test(`the scale of the humidity is right at ${width} px`, async () => {
    await show({ width });
    for (const value of [0, 15, 30, 49, 55, 100]) {
      await report({ set: { extract_air_humidity: String(value) } });
      const { scale, marker, zone, limits, colours } = await card().locator(".scale").evaluate((root) => {
        const box = (element: Element) => {
          const { left, right, top, bottom, width } = element.getBoundingClientRect();
          return { left, right, top, bottom, middle: left + width / 2 };
        };
        return {
          scale: box(root),
          marker: box(root.querySelector(".now")!),
          zone: box(root.querySelector(".on")!),
          limits: [...root.querySelectorAll("span")].map((item) => ({ text: item.textContent, ...box(item) })),
          colours: [...root.querySelectorAll("i")].map((item) => getComputedStyle(item).backgroundColor),
        };
      });
      const at = (percent: number) => scale.left + ((scale.right - scale.left) * percent) / 100;
      const close = (a: number, b: number, what: string) => assert.ok(Math.abs(a - b) <= 1.5, `${value}%, ${what}: ${a} and ${b}`);
      close(marker.middle, at(value), "marker");
      assert.ok(marker.middle >= zone.left - 1.5 && marker.middle <= zone.right + 1.5, `${value}%: the marker is outside its range`);
      assert.deepEqual(limits.map((limit) => limit.text), ["20", "30", "50", "60"]);
      limits.forEach((limit, i) => {
        close(limit.middle, at(Number(limit.text)), `limit ${limit.text}`);
        if (i) assert.ok(limit.left > limits[i - 1]!.right + 3, `${limit.text} is too close to the limit before`);
        assert.ok(limit.top >= marker.bottom, "the marker covers a number");
      });
      assert.equal(new Set(colours).size, 3);
    }
  });
}

test("the air streams have the same names on a phone and on a wide screen", async () => {
  for (const width of [320, 420, 1200]) {
    await show({ width });
    for (const name of ["Nawiew", "Wywiew", "Czerpnia", "Wyrzutnia"]) {
      assert.ok(await card().locator("svg text").filter({ hasText: new RegExp(`^${name}$`) }).isVisible(), `${name}, ${width} px`);
    }
  }
});

test("wrong thresholds of the filter are refused", async () => {
  const refused = (options: object) => show(options as Show).then(() => "accepted", (error: Error) => error.message);
  assert.match(await refused({ filter_warning_days: 5, filter_alert_days: 10 }), /filter_warning_days/);
  assert.match(await refused({ filter_warning_days: "soon" }), /filter_warning_days/);
  assert.equal(await refused({ filter_warning_days: 10, filter_alert_days: 10 }), "accepted");
  assert.equal(await refused({ filter_alert_days: 45 }), "accepted");
});

test("wrong limits of the humidity are refused", async () => {
  const refused = (options: object) => show(options as Show).then(() => "accepted", (error: Error) => error.message);
  assert.match(await refused({ humidity_warning_below: 55, humidity_warning_above: 45 }), /humidity_warning_below/);
  assert.match(await refused({ humidity_alert_above: "wet" }), /humidity_alert_above/);
  assert.equal(await refused({ humidity_alert_below: 30, humidity_warning_below: 40, humidity_warning_above: 60, humidity_alert_above: 70 }), "accepted");
  assert.equal(await refused({ humidity_warning_below: 10 }), "accepted");
});

test("a tap on a part opens its details", async () => {
  await show();
  const opened = page.evaluate(() => new Promise((resolve) =>
    addEventListener("hass-more-info", (event) => resolve((event as CustomEvent).detail.entityId), { once: true })));
  await card().locator("svg").getByRole("button", { name: "Nagrzewnica" }).click();
  assert.equal(await opened, "sensor.flexit_nordic_moc_grzejnika");

  // Every part must react to a tap in its middle, also when mirrored.
  for (const model of ["S7 SW RER", "S7 SW REL", "899999"]) {
    await show({ model });
    for (const part of await card().locator("svg .tap").all()) await part.click({ trial: true });
  }
});

test("animations run, but not off screen and not with reduced motion", async () => {
  const running = () => page.evaluate(() =>
    document.querySelector("flexit-nordic-card")!.shadowRoot!.getAnimations()
      .filter((animation) => animation.playState === "running").length);
  await show();
  await page.waitForTimeout(200);
  assert.ok((await running()) > 0);
  await page.evaluate(() => { document.querySelector("main")!.style.marginTop = "5000px"; });
  await page.waitForTimeout(200);
  assert.equal(await running(), 0);
  await page.evaluate(() => { document.querySelector("main")!.style.marginTop = ""; });
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.waitForTimeout(200);
  assert.equal(await running(), 0);
  await page.emulateMedia({ reducedMotion: null });
});

test("a change in another part of the house does not redraw the card", async () => {
  await show();
  const updates = await page.evaluate(async () => {
    const element = document.querySelector("flexit-nordic-card") as any;
    let count = 0;
    const updated = element.updated;
    element.updated = function (...args: unknown[]) { count++; return updated?.apply(this, args); };
    const hass = element.hass;
    const set = async (id: string, state: string) => {
      const previous = element.hass.states[id] ?? { entity_id: id, attributes: {} };
      element.hass = { ...element.hass, states: { ...element.hass.states, [id]: { ...previous, state } } };
      await element.updateComplete;
    };
    await set("light.kitchen", "on");
    const other = count;
    await set("sensor.flexit_nordic_wilgotnosc", "60");
    element.hass = hass;
    return [other, count];
  });
  assert.deepEqual(updates, [0, 1]);
});

const chart = () => card().locator("flexit-nordic-card-chart");
const slider = () => chart().getByRole("slider", { name: /^Temp/ });
const speeds = () => chart().getByRole("slider", { name: /^(Prędkości|Speeds)$/ });
const humidity = () => chart().getByRole("slider", { name: /^(Wilgotność|Humidity)$/ });
const unfold = () => button(/^(Wykresy z ostatniej doby|Charts of the last 24 hours)$/).click();
const asked = () => page.evaluate(() => preview.asked.length);
const reads = async () => (await chart().locator("section").innerText()).replace(/\s+/g, " ");
/** The screen that the card is on has to tell that it is visible, which takes a moment. */
const drawn = () => chart().locator("path").nth(3).waitFor({ state: "attached" });
const showChart = async (options: Show = {}) => {
  await show(options);
  await unfold();
  await drawn();
};

test("the charts are folded until they are wanted, and their history is not loaded before", async () => {
  await show();
  await page.waitForFunction(() => (document.querySelector("flexit-nordic-card") as unknown as { visible: boolean }).visible);
  assert.equal(await button("Wykresy z ostatniej doby").getAttribute("aria-expanded"), "false");
  assert.equal(await chart().count(), 0);
  assert.equal(await asked(), 0);
  await unfold();
  await drawn();
  assert.equal(await button("Wykresy z ostatniej doby").getAttribute("aria-expanded"), "true");
  assert.equal(await asked(), 1);
  assert.equal(await field(FAN).count(), 0, "the settings stay folded");
  await unfold();
  assert.equal(await chart().count(), 0);
});

for (const width of [320, 420, 760, 1200]) {
  test(`nothing overlaps in the charts at ${width} px`, async () => {
    const problems: string[] = [];
    for (const [language, theme] of [["pl", "dark"], ["en", "light"]] as const) {
      await showChart({ width, language, theme });
      problems.push(...(await page.evaluate(layoutProblems)).map((problem) => `${language}: ${problem}`));
      const box = (await humidity().boundingBox())!;
      await page.mouse.move(box.x + box.width * (930 / 1440), box.y + 20);
      await chart().locator(".cursor").first().waitFor();
      problems.push(...(await page.evaluate(layoutProblems)).map((problem) => `${language}, reading: ${problem}`));
      await card().screenshot({ path: `shots/chart-${width}-${language}.png` });
      await page.mouse.move(0, 0);
    }
    assert.deepEqual(problems, []);
  });
}

test("the second chart shows the speeds of the fans and of the rotor in percent", async () => {
  await showChart();
  const group = chart().getByRole("group", { name: "Prędkości" });
  assert.equal(await group.locator("path").count(), 3);
  assert.match((await group.innerText()).replace(/\s+/g, " "), /^Prędkości Nawiew 35\s?% Wyrzutnia 35\s?% Rotor 5\s?% 0\s?% 25\s?% 50\s?% 75\s?% 100\s?% /);
  const opened = card().evaluate((element) => new Promise((resolve) =>
    element.addEventListener("hass-more-info", (event) => resolve((event as CustomEvent).detail.entityId))));
  await group.getByRole("button", { name: /Rotor/ }).click();
  assert.equal(await opened, "sensor.flexit_nordic_predkosc_wymiennika");
});

test("the third chart shows the humidity of the extract air", async () => {
  await showChart();
  const group = chart().getByRole("group", { name: "Wilgotność" });
  assert.equal(await group.locator("path").count(), 1);
  assert.match((await group.innerText()).replace(/\s+/g, " "), /^Wilgotność Wilgotność 49\s?% 40\s?% 50\s?% .*80\s?% /);
  const opened = card().evaluate((element) => new Promise((resolve) =>
    element.addEventListener("hass-more-info", (event) => resolve((event as CustomEvent).detail.entityId))));
  await group.getByRole("button", { name: /Wilgotność/ }).click();
  assert.equal(await opened, "sensor.flexit_nordic_wilgotnosc");
  await report({ set: { extract_air_humidity: null } });
  await drawn();
  assert.equal(await humidity().count(), 0);
  assert.equal(await speeds().count(), 1);
});

test("all the charts show the same day and are read together, whichever the pointer is over", async () => {
  await showChart();
  const now = await reads();
  const boxes = await Promise.all([slider(), speeds(), humidity()].map(async (plot) => (await plot.boundingBox())!));
  boxes.slice(1).forEach((box, i) => {
    const above = boxes[i]!;
    assert.deepEqual([box.x, box.width], [above.x, above.width]);
    assert.ok(box.y > above.y + above.height);
  });
  const found: string[] = [];
  for (const box of boxes) {
    // A quarter of an hour of deicing, with the supply fan slower than the exhaust fan.
    await page.mouse.move(box.x + box.width * (337 / 1440), box.y + 20);
    found.push(await reads());
    const cursors = await chart().locator(".cursor").evaluateAll((list) => list.map((item) => item.getBoundingClientRect().left));
    assert.equal(cursors.length, 3);
    assert.equal(new Set(cursors).size, 1);
    assert.equal(await chart().locator(".dot").count(), 8);
    await page.mouse.move(box.x + box.width / 2, 0);
    assert.equal(await reads(), now);
  }
  assert.equal(new Set(found).size, 1);
  assert.match(found[0]!, /^\d\d:\d\d Odszranianie Czerpnia .*\d\d:\d\d Odszranianie Nawiew 40\s?% Wyrzutnia 90\s?% Rotor \d+\s?% .*\d\d:\d\d Odszranianie Wilgotność 4\d\s?%/);
});

test("the speeds can be read with the keyboard", async () => {
  await showChart();
  await speeds().focus();
  await page.keyboard.press("Home");
  assert.match((await speeds().getAttribute("aria-valuetext"))!, /^\d\d:\d\d, Normalna praca, Nawiew 70\s?%, Wyrzutnia 90\s?%, Rotor \d+\s?%$/);
  await page.keyboard.press("Escape");
  assert.equal(await chart().locator(".cursor").count(), 0);
});

test("two fans with the same speed are two lines next to each other", async () => {
  await showChart();
  // Both are at 100 % at the top, so a line that hides the other would have the same top edge.
  const [supply, exhaust] = await Promise.all(["supplyFan", "exhaustFan"].map(async (key) => (await chart().locator(`path.${key}`).boundingBox())!));
  const apart = exhaust!.y - supply!.y;
  assert.ok(apart >= 1.9 && apart <= 2.1, `${apart} px apart`);
});

test("a unit that does not report the speeds has only the temperatures", async () => {
  await showChart();
  await report({ set: { supply_air_fan_control_signal: null, exhaust_air_fan_control_signal: null, heat_exchanger_speed: null } });
  await drawn();
  assert.equal(await speeds().count(), 0);
  assert.equal(await slider().count(), 1);
});

test("the chart shows four temperatures of the last day and the states of the unit", async () => {
  await showChart();
  const [message] = await page.evaluate(() => preview.asked);
  const { start_time, end_time, entity_ids, ...rest } = message as { start_time: string; end_time: string; entity_ids: string[] };
  assert.equal(Date.parse(end_time) - Date.parse(start_time), 24 * 3_600_000);
  assert.equal(entity_ids.length, 11);
  assert.deepEqual(rest, {
    type: "history/history_during_period", minimal_response: true, no_attributes: true, significant_changes_only: false,
  });
  assert.equal(await chart().locator("path:is(.outside, .supply, .extract, .exhaust)").count(), 4);
  assert.match(await reads(), /Czerpnia 9,8° .*Nawiew 21,5° .*Wywiew 22,1° .*Wyrzutnia 17,0°/);
  assert.equal(await chart().locator(".strip .info").count(), 3);
});

test("the chart reads the values under the pointer and forgets them when it leaves", async () => {
  await showChart();
  const now = await reads();
  const box = (await slider().boundingBox())!;
  // An hour of dehumidification began 9 hours ago.
  await page.mouse.move(box.x + box.width * (930 / 1440), box.y + 20);
  assert.match(await reads(), /\d\d:\d\d Osuszanie/);
  assert.match(await reads(), /Wywiew 2[34],\d°/);
  assert.equal(await chart().locator(".dot:is(.outside, .supply, .extract, .exhaust)").count(), 4);
  await page.mouse.move(box.x + box.width / 2, box.y - 200);
  assert.equal(await reads(), now);
});

test("the switches of the heater and of the free cooling do not say that they work now", async () => {
  for (const [language, settings, ...names] of [
    ["pl", "Ustawienia", "Free cooling: Chłodzenie w razie potrzeby", "Nagrzewnica: Grzanie w razie potrzeby"],
    ["en", "Settings", "Free cooling: Cool when needed", "Heater: Heat when needed"],
  ] as const) {
    await show({ language });
    await button(settings).click();
    for (const name of names) assert.equal(await card().getByRole("switch", { name, exact: true }).count(), 1, name);
  }
});

test("the chart shows when the heater worked and with what power", async () => {
  await showChart();
  const heater = chart().locator(".power path");
  assert.equal(await heater.count(), 1);
  assert.match(await reads(), /Nagrzewnica 0 W .*1,5 kW/);
  const plot = (await slider().boundingBox())!;
  const bars = (await heater.boundingBox())!;
  // It worked from 5:20 to 6:30 after the start of the day.
  assert.ok(Math.abs(bars.x - (plot.x + plot.width * (320 / 1440))) < 3, "the start of the heating");
  assert.ok(Math.abs(bars.width - plot.width * (70 / 1440)) < 4, "the end of the heating");
  await page.mouse.move(plot.x + plot.width * (335 / 1440), bars.y + bars.height / 2);
  assert.match(await reads(), /Nagrzewnica 1,25 kW/);
  assert.match((await slider().getAttribute("aria-valuetext"))!, /Nagrzewnica 1,25 kW/);
  await page.mouse.move(plot.x + plot.width / 2, plot.y - 200);
  const opened = card().evaluate((element) => new Promise((resolve) =>
    element.addEventListener("hass-more-info", (event) => resolve((event as CustomEvent).detail.entityId))));
  await chart().getByRole("button", { name: /Nagrzewnica/ }).click();
  assert.match(String(await opened), /^sensor\./);
});

test("a day without heating has an empty strip, and a unit without a heater has none", async () => {
  await page.evaluate(() => { preview.history = "warm"; });
  await showChart();
  assert.equal(await chart().locator(".power").count(), 1);
  assert.equal(await chart().locator(".power path").count(), 0);
  await page.evaluate(() => { preview.history = "day"; });
  await showChart({ scene: "no_heater" });
  assert.equal(await chart().locator(".power").count(), 0);
  assert.doesNotMatch(await reads(), /Nagrzewnica/);
});

test("the chart shows when the unit was switched off", async () => {
  await page.evaluate(() => { preview.history = "stopped"; });
  await showChart();
  await page.evaluate(() => { preview.history = "day"; });
  const box = (await slider().boundingBox())!;
  await page.mouse.move(box.x + box.width * (650 / 1440), box.y + 20);
  assert.match(await reads(), /^\d\d:\d\d Wyłączona /);
  await page.mouse.move(box.x + box.width * (701 / 1440), box.y + 20);
  assert.match(await reads(), /^\d\d:\d\d Uruchamianie wentylacji /);
  assert.equal(await chart().locator(".strip .alert").count(), 1);
  assert.equal(await chart().locator(".strip .warning").count(), 0);
  await page.mouse.move(0, 0);
});

test("the name of the chart is in the middle, and reading does not move the chart", async () => {
  for (const width of [340, 1200]) {
    await showChart({ width });
    const title = (await chart().locator("h3").first().evaluate((element) => {
      const range = document.createRange();
      range.selectNodeContents(element);
      const { left, right } = range.getBoundingClientRect();
      const box = element.closest("section")!.getBoundingClientRect();
      return (left + right) / 2 - (box.left + box.right) / 2;
    }));
    assert.ok(Math.abs(title) < 1.5, `${width}: ${title} px from the middle`);
    const box = (await slider().boundingBox())!;
    for (const minute of [335, 930, 1200]) {
      await page.mouse.move(box.x + box.width * (minute / 1440), box.y + 20);
      assert.match(await reads(), /^\d\d:\d\d /);
      assert.deepEqual(await slider().boundingBox(), box);
    }
    await page.mouse.move(0, 0);
  }
});

test("the chart can be read with the keyboard", async () => {
  await showChart();
  await slider().focus();
  await page.keyboard.press("ArrowLeft");
  const first = await slider().getAttribute("aria-valuetext");
  assert.match(first!, /\d\d:\d\d, Normalna praca, Czerpnia/);
  await page.keyboard.press("Home");
  assert.notEqual(await slider().getAttribute("aria-valuetext"), first);
  assert.equal(await slider().getAttribute("aria-valuenow"), "0");
  await page.keyboard.press("Escape");
  assert.equal(await chart().locator(".dot").count(), 0);
});

test("the name of an air stream opens its history in Home Assistant", async () => {
  await showChart();
  const opened = card().evaluate((element) => new Promise((resolve) =>
    element.addEventListener("hass-more-info", (event) => resolve((event as CustomEvent).detail.entityId))));
  await chart().getByRole("group", { name: "Temperatury" }).getByRole("button", { name: /Wyrzutnia/ }).click();
  assert.equal(await opened, "sensor.flexit_nordic_temperatura_powietrza_wyrzucanego");
});

test("the chart loads again every five minutes, but only while it is on the screen", async () => {
  await showChart();
  assert.equal(await asked(), 1);
  await page.clock.fastForward(4 * 60_000);
  await report({});
  assert.equal(await asked(), 1);
  await page.clock.fastForward(61_000);
  await page.waitForFunction(() => preview.asked.length === 2);
  await page.evaluate(() => { document.querySelector("main")!.style.marginTop = "3000px"; });
  await page.waitForFunction(() => document.querySelector("flexit-nordic-card")!.hasAttribute("paused"));
  await page.clock.fastForward(20 * 60_000);
  assert.equal(await asked(), 2);
  await page.evaluate(() => { document.querySelector("main")!.style.marginTop = ""; });
  await page.waitForFunction(() => preview.asked.length === 3);
});

test("without any history the card says so instead of drawing empty charts", async () => {
  for (const history of ["nothing", "error"] as const) {
    await page.evaluate((answer) => { preview.history = answer; }, history);
    await show();
    await unfold();
    await chart().getByText("Brak historii w Home Assistant").waitFor();
    assert.equal(await chart().getByRole("slider").count(), 0);
    assert.equal(await button(/^Dom/).count(), 1);
    assert.equal(await card().getByRole("alert").count(), 0);
  }
  await page.evaluate(() => { preview.history = "day"; });
  await show({ hide: ["chart"] });
  assert.equal(await button("Wykresy z ostatniej doby").count(), 0);
  await showChart({ scene: "upstream" });
  assert.equal(await chart().locator(".strip").count(), 0);
});

/** A finger that touches the chart at a part of its width, as the browser reports it. */
const touch = (types: string[], part: number) => slider().evaluate((plot, [names, at]) => {
  const { left, top, width } = plot.getBoundingClientRect();
  for (const type of names) {
    plot.dispatchEvent(new PointerEvent(type, {
      pointerType: "touch", clientX: left + width * at, clientY: top + 20, bubbles: type !== "pointerleave", composed: true,
    }));
  }
}, [types, part] as const);

test("a touch leaves the values until the next one elsewhere, and scrolling the page leaves nothing", async () => {
  await showChart();
  const now = await reads();
  await touch(["pointerdown", "pointermove", "pointerup", "pointerleave"], 0.5);
  assert.notEqual(await reads(), now);
  await card().locator("h2").dispatchEvent("pointerdown", { pointerType: "touch", bubbles: true, composed: true });
  assert.equal(await reads(), now);
  await touch(["pointerdown", "pointermove", "pointercancel", "pointerleave"], 0.5);
  assert.equal(await reads(), now);
});

test("a time that is older than a day is no longer read", async () => {
  await showChart();
  const now = await reads();
  await touch(["pointerdown", "pointerup", "pointerleave"], 0.001);
  assert.notEqual(await reads(), now);
  await page.clock.fastForward(6 * 60_000);
  await page.waitForFunction(() => preview.asked.length === 2);
  await page.waitForTimeout(20);
  assert.equal(await reads(), now);
});

test("the chart goes on loading after the card was moved to another view and back", async () => {
  await showChart();
  await page.evaluate(() => {
    const main = document.querySelector("main")!;
    const element = main.firstChild!;
    element.remove();
    main.append(element);
  });
  await page.waitForFunction(() => !document.querySelector("flexit-nordic-card")!.hasAttribute("paused"));
  await page.clock.fastForward(5 * 60_000 + 1000);
  await page.waitForFunction(() => preview.asked.length === 2);
});

test("the lines of one unit are not shown for another", async () => {
  await showChart();
  await page.evaluate(async () => {
    preview.history = "error";
    const element = document.querySelector("flexit-nordic-card") as HTMLElement & { setConfig(config: object): void; updateComplete: Promise<unknown> };
    element.setConfig({ entities: { outside: "sensor.other" } });
    await element.updateComplete;
  });
  await chart().locator("path").first().waitFor({ state: "detached" });
  await page.evaluate(() => { preview.history = "day"; });
});

test("the chart follows a change of the theme at once", async () => {
  await showChart();
  assert.equal(await chart().locator("section.dark").count(), 1);
  await page.evaluate(async () => {
    const element = document.querySelector("flexit-nordic-card") as HTMLElement & { hass: object; updateComplete: Promise<unknown> };
    element.hass = { ...element.hass, themes: { darkMode: false } };
    await element.updateComplete;
  });
  assert.equal(await chart().locator("section.dark").count(), 0);
});

test("an empty option means its default", async () => {
  const empty = Object.fromEntries(["device_id", "orientation", "power_entity", "hide", "read_only", "filter_months", "filter_warning_days",
    "filter_alert_days", "humidity_alert_below", "humidity_warning_above", "show_settings", "entities"].map((name) => [name, ""]));
  for (const value of ["", null]) {
    await show({ model: "S7 SW REL", ...Object.fromEntries(Object.keys(empty).map((name) => [name, value])) });
    assert.equal(await button("Ustawienia").count(), 1);
    assert.match(await text(), /Filtr\s+31\s?%/);
    const x = (name: string) => card().locator("svg text", { hasText: name }).first().evaluate((label) => label.getBoundingClientRect().left);
    assert.ok(await x("Czerpnia") < await x("Nawiew"), "the model says that it is a left-hand unit");
  }
});
