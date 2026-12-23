import { nothing, svg, type TemplateResult } from "lit";
import type { Side } from "../types.ts";
import {
  airCycle, coil, DEFS, drawer, duct, ductLabel, fan, fanReading, filterLabels, heaterLabel, humidityLabel, mirror, rotor, ROTOR_DEFS,
  rotorLabel, stream, type View,
} from "./parts.ts";

/**
 * Nordic KS3: a cabinet above a cooker, with the ducts on the top and the cooker hood below. The rotor lies near
 * the bottom. Order of the ducts and place of the parts as in the installation instructions for a right-hand unit.
 */
const DUCT = { exhaust: 80, extract: 226, supply: 372, outside: 532 };
const ORDER = ["exhaust", "extract", "supply", "outside"] as const;

const PATH = {
  extract: `M${DUCT.extract} 140V380`,
  exhaust: `M${DUCT.extract} 480V520H${DUCT.exhaust}V140`,
  outside: `M${DUCT.outside} 140V520H${DUCT.supply}V480`,
  supply: `M${DUCT.supply} 380V140`,
};

export function kitchen(side: Side, view: View): TemplateResult {
  const { r, x } = view;
  const m = mirror(side);
  const { outside, supply, extract, exhaust } = r.temps;
  const inwards = airCycle(r.supplyFan);
  const outwards = airCycle(r.exhaustFan);
  // Seen from the front, the first and the third duct from the left are in the front row, in both versions.
  const front = side === "right" ? 0 : 1;
  const ducts = (row: number) => ORDER.map((air, i) =>
    i % 2 === row ? (row === front ? duct(DUCT[air], 37, 80, 116) : duct(DUCT[air], 33, 74, 108)) : nothing);

  return svg`<svg viewBox="0 0 620 592" part="drawing">
    <defs>${DEFS}${ROTOR_DEFS}</defs>
    <g transform=${m.transform}>
      <path d="M20 130L44 104H576L600 130Z" fill="var(--fnc-steel-dark)"></path>
      ${ducts(1 - front)}${ducts(front)}
      <g transform="translate(${DUCT.exhaust} 0) scale(1 -1)">${duct(0, 30, -582, -550)}</g>
      <rect class="cabinet" x="20" y="128" width="580" height="432" rx="6" fill="url(#steel)"></rect>
      <rect x="32" y="140" width="556" height="408" rx="3" fill="var(--fnc-inside)"></rect>

      ${stream(PATH.extract, extract, outwards)}
      ${stream(PATH.exhaust, exhaust, outwards)}
      ${stream(PATH.outside, outside, inwards)}
      ${stream(PATH.supply, supply, inwards)}

      <g transform="translate(299 430) rotate(-90) translate(-311 -345)">${rotor(r.rotor)}</g>
      ${plate(DUCT.supply)}${fan(DUCT.supply, 312, r.supplyFan)}
      ${plate(DUCT.exhaust)}${fan(DUCT.exhaust, 312, r.exhaustFan)}
      <g transform="translate(${DUCT.supply - 80} -90)">${coil(r.heater)}</g>
      ${drawer(DUCT.extract, 146)}${drawer(DUCT.outside, 146)}
      ${r.rotor === undefined ? nothing : svg`<rect class="display" x="239" y="432" width="120" height="36" rx="4"></rect>`}
    </g>
    <!-- labels -->
    ${ORDER.map((air) => ductLabel(view, m, air, DUCT[air]))}
    <text class="note wide" text-anchor=${m.start} x=${m.x(DUCT.exhaust + 40)} y="580">${x.t("mode.hood")}</text>
    ${filterLabels(view, m, [DUCT.extract, 146], [DUCT.outside, 146])}
    <g class="light">
      ${rotorLabel(view, m, [166, 366, 266, 128], { x: 299, y: 456 })}
      ${fanReading(view, m, "supplyFan", [326, 262, 184, 100], { x: 463, y: 308 })}
      ${fanReading(view, m, "exhaustFan", [32, 262, 172, 100], { x: 164, y: 308 })}
      ${humidityLabel(view, m, [250, 222, 66, 50], { x: 254, y: 240, anchor: "start" })}
      ${heaterLabel(view, m, [334, 204, 176, 54], { x: 463, y: 222 })}
    </g>
  </svg>`;
}

const plate = (x: number) => svg`<rect class="plate" x=${x - 43} y="263" width="86" height="98"></rect>`;
