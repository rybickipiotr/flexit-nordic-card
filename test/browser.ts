/** Renders the card in Chromium and checks what unit tests cannot see. Screenshots go to shots/. */
import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";
import { after, before, test } from "node:test";
import { chromium, type Browser, type Page } from "playwright-core";
import type { Show } from "../dev/mock.ts";

declare const preview: {
  calls: string[];
  scenes: string[];
  failAt: number;
  show(options: Show): Promise<HTMLElement>;
};

let browser: Browser;
let page: Page;
const errors: string[] = [];

before(async () => {
  await mkdir("shots", { recursive: true });
  browser = await chromium.launch();
  page = await browser.newPage({ viewport: { width: 1240, height: 1000 } });
  page.setDefaultTimeout(3000);
  page.on("pageerror", (error) => errors.push(error.message));
  page.on("console", (message) => {
    if (["error", "warning"].includes(message.type())) errors.push(message.text());
  });
  await page.goto(new URL("../dev/index.html", import.meta.url).href);
});
after(async () => {
  await browser?.close();
  assert.deepEqual(errors, []);
});

const show = (options: Show = {}) => page.evaluate(async (o) => void (await preview.show(o)), options);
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
    if (element.localName === "button" && element.scrollWidth > element.clientWidth + 1) {
      problems.push(`the text of button "${element.textContent!.trim()}" is cut`);
    }
  }
  const text = root.querySelector("ha-card")!.textContent!;
  if (/undefined|NaN|null|\{\w+\}/.test(text)) problems.push(`broken text: ${text}`);
  return problems;
}

for (const width of [320, 420, 1200]) {
  for (const language of ["pl", "en"]) {
    test(`nothing overlaps at ${width} px in ${language}`, async () => {
      const problems: string[] = [];
      for (const scene of await page.evaluate(() => preview.scenes)) {
        for (const model of ["S7 SW RER", "S7 SW REL", "899999"]) {
          await show({ scene, model, language, width });
          problems.push(...(await page.evaluate(layoutProblems)).map((problem) => `${scene}, ${model}: ${problem}`));
        }
      }
      assert.deepEqual(problems, []);
    });
  }
}

test("takes screenshots", async () => {
  const shots: [string, Show][] = [
    ...(await page.evaluate(() => preview.scenes)).map((scene): [string, Show] => [scene, { scene }]),
    ["left-light", { scene: "shower", model: "S7 SW REL", theme: "light", language: "en" }],
    ["neutral", { model: "899999" }],
    ["phone", { width: 380, scene: "deicing" }],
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

test("read_only hides the controls and hide removes a section", async () => {
  await show({ read_only: true });
  assert.equal(await button(/^Dom/).count(), 0);
  await show({ hide: ["drawing", "indicators"] });
  assert.equal(await card().locator("svg").count(), 0);
  assert.doesNotMatch(await text(), /Wilgotność wywiewu/);
  assert.equal(await button(/^Dom/).count(), 1);
});

test("a tap on a part opens its details", async () => {
  await show();
  const opened = page.evaluate(() => new Promise((resolve) =>
    addEventListener("hass-more-info", (event) => resolve((event as CustomEvent).detail.entityId), { once: true })));
  await button("Nagrzewnica").click();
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
