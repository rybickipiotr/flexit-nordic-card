/** Makes the pictures of the README from the preview page: npm run images. */
import { mkdir } from "node:fs/promises";
import { chromium, type Locator } from "playwright-core";
import sharp from "sharp";
import type { Show } from "./mock.ts";

declare const preview: { show(options: Show): Promise<HTMLElement> };

/** The pictures that also exist in motion, for the top of the README. */
const MOVING = ["card", "card-light"];
const LOOP_MS = 4_000;
const FRAMES = 60;

const INTAKE = {
  intake_entity: "switch.damper",
  intake_name: "Air intake",
  intake_positions: [{ state: "on", name: "Wall" }, { state: "off", name: "Ground pipe" }],
};

const IMAGES: [name: string, options: Show, part?: "drawing" | "settings" | "intake"][] = [
  ["card", { language: "en", scene: "shower" }],
  ["card-light", { language: "en", theme: "light", scene: "shower" }],
  ["intake", { language: "en", width: 500, ...INTAKE }, "intake"],
  ["intake-light", { language: "en", width: 500, theme: "light", ...INTAKE }, "intake"],
  ["phone", { language: "en", width: 400 }],
  ["settings", { language: "en", width: 1000 }, "settings"],
  ["settings-light", { language: "en", width: 1000, theme: "light" }, "settings"],
  ["s7-left", { language: "en", model: "S7 SW REL" }, "drawing"],
  ["ks3", { language: "en", model: "KS3 RER" }, "drawing"],
  ["cl4", { language: "en", model: "CL4 RER" }, "drawing"],
  ["l6", { language: "en", model: "L6 SW" }, "drawing"],
  ["wh4", { language: "en", model: "WH4" }, "drawing"],
];

/** Every animation makes a whole number of turns in the loop, so the last frame leads to the first one. */
async function film(card: Locator, path: string): Promise<void> {
  const frames: Buffer[] = [];
  for (let i = 0; i < FRAMES; i++) {
    await card.evaluate((element, [part, loop]) => {
      for (const animation of element.shadowRoot!.getAnimations()) {
        const { duration, direction } = animation.effect!.getComputedTiming();
        const turn = Number(duration) * (direction === "alternate" ? 2 : 1);
        animation.pause();
        animation.currentTime = part * turn * Math.max(1, Math.round(loop / turn));
      }
    }, [i / FRAMES, LOOP_MS] as const);
    frames.push(await card.screenshot());
  }
  await sharp(frames, { join: { animated: true } })
    .webp({ quality: 80, effort: 5, loop: 0, delay: frames.map(() => Math.round(LOOP_MS / FRAMES)) })
    .toFile(path);
}

await mkdir("docs/images", { recursive: true });
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1240, height: 1200 }, reducedMotion: "reduce" });
await page.goto(new URL("index.html", import.meta.url).href);
await page.addStyleTag({ content: "body { font-family: Roboto, Lato, sans-serif; }" });
for (const [name, options, part] of IMAGES) {
  await page.evaluate(async (o) => void (await preview.show(o)), { width: 1200, ...options });
  await page.locator("flexit-nordic-card-chart path").first().waitFor({ state: "attached" });
  const card = page.locator("flexit-nordic-card");
  const path = `docs/images/${name}.png`;
  if (part === "settings" || part === "intake") {
    if (part === "settings") await card.getByRole("button", { name: "Settings", exact: true }).click();
    const section = part === "settings" ? card.locator(".settings") : card.locator("section", { hasText: INTAKE.intake_name }).last();
    // With the padding of the card, because the section itself has none.
    const { x, y, width, height } = (await section.boundingBox())!;
    await page.screenshot({ path, fullPage: true, clip: { x: x - 16, y: y - 16, width: width + 32, height: height + 32 } });
  } else await (part ? card.locator("svg[part=drawing]") : card).screenshot({ path });
  if (MOVING.includes(name)) {
    await page.emulateMedia({ reducedMotion: null });
    await film(card, `docs/images/${name}.webp`);
    await page.emulateMedia({ reducedMotion: "reduce" });
  }
}
await browser.close();
