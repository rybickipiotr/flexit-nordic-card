/** Makes the pictures of the README from the preview page: npm run images. */
import { mkdir } from "node:fs/promises";
import { chromium } from "playwright-core";
import type { Show } from "./mock.ts";

declare const preview: { show(options: Show): Promise<HTMLElement> };

const IMAGES: [name: string, options: Show, part?: "drawing" | "settings"][] = [
  ["card", { language: "en", scene: "shower" }],
  ["card-light", { language: "en", theme: "light", scene: "shower" }],
  ["phone", { language: "en", width: 400 }],
  ["settings", { language: "en", width: 1000 }, "settings"],
  ["settings-light", { language: "en", width: 1000, theme: "light" }, "settings"],
  ["s7-left", { language: "en", model: "S7 SW REL" }, "drawing"],
  ["ks3", { language: "en", model: "KS3 RER" }, "drawing"],
  ["cl4", { language: "en", model: "CL4 RER" }, "drawing"],
  ["l6", { language: "en", model: "L6 SW" }, "drawing"],
  ["wh4", { language: "en", model: "WH4" }, "drawing"],
];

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
  if (part === "settings") {
    await card.getByRole("button", { name: "Settings", exact: true }).click();
    // With the padding of the card, because the section itself has none.
    const { x, y, width, height } = (await card.locator(".settings").boundingBox())!;
    await page.screenshot({ path, fullPage: true, clip: { x: x - 16, y: y - 16, width: width + 32, height: height + 32 } });
  } else await (part ? card.locator("svg[part=drawing]") : card).screenshot({ path });
}
await browser.close();
