import type { TemplateResult } from "lit";
import type { Family, Unit } from "../model.ts";
import type { Side } from "../types.ts";
import { attic, ceiling } from "./flat.ts";
import { heatpump } from "./heatpump.ts";
import { kitchen } from "./kitchen.ts";
import { neutral } from "./neutral.ts";
import type { View } from "./parts.ts";
import { upright } from "./upright.ts";

const DRAWINGS: Record<Family, (side: Side, view: View) => TemplateResult> = { upright, ceiling, attic, kitchen, heatpump, neutral };

export function drawing(unit: Unit, view: View): TemplateResult {
  return DRAWINGS[unit.family](unit.side, view);
}
