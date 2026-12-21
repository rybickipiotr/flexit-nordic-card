import type { TemplateResult } from "lit";
import type { Family, Unit } from "../model.ts";
import type { Side } from "../types.ts";
import { neutral } from "./neutral.ts";
import type { View } from "./parts.ts";
import { upright } from "./upright.ts";

const DRAWINGS: Partial<Record<Family, (side: Side, view: View) => TemplateResult>> = { upright };

export function drawing(unit: Unit, view: View): TemplateResult {
  return (DRAWINGS[unit.family] ?? neutral)(unit.side, view);
}
