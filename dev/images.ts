/** Makes the pictures of the README from the preview page: npm run images, or npm run images -- card phone for some of them. */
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
  intake_positions: [{ state: "on", name: "Wall" }, { state: "off", name: "Earth tube" }],
};

const CHARTS = ["Temperatures", "Speeds", "Humidity"] as const;
type Chart = (typeof CHARTS)[number];
/** Where the pictures of the charts read the values: during the shower of the preview. */
const READ = 930 / 1440;

const IMAGES: [name: string, options: Show, part?: "drawing" | "settings" | "intake" | Chart][] = [
  ["card", { language: "en", scene: "shower" }],
  ["card-light", { language: "en", theme: "light", scene: "shower" }],
  ["intake", { language: "en", width: 500, ...INTAKE }, "intake"],
  ["intake-light", { language: "en", width: 500, theme: "light", ...INTAKE }, "intake"],
  ["temperatures", { language: "en", width: 1000 }, "Temperatures"],
  ["temperatures-light", { language: "en", width: 1000, theme: "light" }, "Temperatures"],
  ["speeds", { language: "en", width: 1000 }, "Speeds"],
  ["speeds-light", { language: "en", width: 1000, theme: "light" }, "Speeds"],
  ["humidity", { language: "en", width: 1000 }, "Humidity"],
  ["humidity-light", { language: "en", width: 1000, theme: "light" }, "Humidity"],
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
const page = await browser.newPage({ viewport: { width: 1240, height: 2200 }, reducedMotion: "reduce" });
await page.goto(new URL("index.html", import.meta.url).href);
await page.addStyleTag({ content: "body { font-family: Roboto, Lato, sans-serif; }" });
const wanted = process.argv.slice(2);
for (const [name, options, part] of IMAGES.filter(([name]) => !wanted.length || wanted.includes(name))) {
  await page.evaluate(async (o) => void (await preview.show(o)), { width: 1200, ...options });
  const card = page.locator("flexit-nordic-card");
  const path = `docs/images/${name}.png`;
  if (part && part !== "drawing") {
    let section = card.locator("section", { hasText: INTAKE.intake_name }).last();
    if (part === "settings") {
      await card.getByRole("button", { name: "Settings", exact: true }).click();
      section = card.locator(".settings");
    } else if (part !== "intake") {
      await card.getByRole("button", { name: "Charts of the last 24 hours", exact: true }).click();
      section = card.getByRole("group", { name: part, exact: true });
      await section.locator("path").first().waitFor({ state: "attached" });
      const plot = (await section.getByRole("slider").boundingBox())!;
      await page.mouse.move(plot.x + plot.width * READ, plot.y + 20);
      await section.locator(".cursor").waitFor();
    }
    // With the padding of the card, because the section itself has none; the button above the charts is closer than that.
    const { x, y, width, height } = (await section.boundingBox())!;
    const above = CHARTS.includes(part as Chart) ? 10 : 16;
    await page.screenshot({ path, fullPage: true, clip: { x: x - 16, y: y - above, width: width + 32, height: height + above + 16 } });
  } else await (part ? card.locator("svg[part=drawing]") : card).screenshot({ path });
  if (MOVING.includes(name)) {
    await page.emulateMedia({ reducedMotion: null });
    await film(card, `docs/images/${name}.webp`);
    await page.emulateMedia({ reducedMotion: "reduce" });
  }
}
await browser.close();
