import { nothing, svg, type TemplateResult } from "lit";
import type { Side } from "../types.ts";
import {
  airCycle, coil, DEFS, drawer, duct, ductLabel, fan, fanReading, filterLabels, heaterLabel, humidityLabel, mirror, rotor, ROTOR_DEFS,
  rotorLabel, stream, type View,
} from "./parts.ts";

/**
 * Nordic S2, S3, S4 and S7: a cabinet with all ducts on top. Order of the ducts and
 * place of the parts as in the installation instructions for a right-hand S7.
 * The path of the air between them is simplified.
 */
const DUCT = { supply: 80, extract: 190, hood: 310, outside: 430, exhaust: 540 };

const PATH = {
  extract: `M${DUCT.extract} 140V270H268`,
  exhaust: `M365 270H${DUCT.exhaust}V140`,
  outside: `M${DUCT.outside} 140V430H365`,
  supply: `M268 430H${DUCT.supply}V140`,
};

export function upright(side: Side, view: View): TemplateResult {
  const { r, x } = view;
  const m = mirror(side);
  const { outside, supply, extract, exhaust } = r.temps;
  const inwards = airCycle(r.supplyFan);
  const outwards = airCycle(r.exhaustFan);

  return svg`<svg viewBox="0 0 620 520" part="drawing">
    <defs>
      ${DEFS}${ROTOR_DEFS}
    </defs>
    <g transform=${m.transform}>
      <path d="M20 130L44 104H576L600 130Z" fill="var(--fnc-steel-dark)"></path>
      ${duct(DUCT.extract, 33, 74, 108)}${duct(DUCT.hood, 22, 84, 108)}${duct(DUCT.exhaust, 33, 74, 108)}
      ${duct(DUCT.supply, 37, 80, 116)}${duct(DUCT.outside, 37, 80, 116)}
      <rect x="52" y="494" width="44" height="14" rx="3" fill="#50585f"></rect>
      <rect x="524" y="494" width="44" height="14" rx="3" fill="#50585f"></rect>
      <rect class="cabinet" x="20" y="128" width="580" height="370" rx="6" fill="url(#steel)"></rect>
      <rect x="32" y="140" width="556" height="346" rx="3" fill="var(--fnc-inside)"></rect>

      ${stream(PATH.extract, extract, outwards)}
      ${stream(PATH.exhaust, exhaust, outwards)}
      ${stream(PATH.outside, outside, inwards, true)}
      ${stream(PATH.supply, supply, inwards)}

      ${rotor(r.rotor)}
      <path class="plate" d="M206 380L122 394V484H206Z"></path>${fan(164, 434, r.supplyFan)}
      <path class="plate" d="M494 226L582 240V330H494Z"></path>${fan(538, 282, r.exhaustFan)}
      ${coil(r.heater)}
      ${drawer(DUCT.extract, 146)}${drawer(DUCT.outside, 146)}
      ${r.rotor === undefined ? nothing : svg`<rect class="display" x="250" y="146" width="120" height="44" rx="4"></rect>`}
    </g>
    <!-- labels -->
    ${(["supply", "extract", "outside", "exhaust"] as const).map((air) => ductLabel(view, m, air, DUCT[air]))}
    <text class="note wide" x=${m.x(DUCT.hood)} y="68">${x.t("mode.hood")}</text>
    ${filterLabels(view, m, [DUCT.extract, 146], [DUCT.outside, 146])}
    <g class="light">
      ${rotorLabel(view, m, [250, 146, 120, 334], { x: 310, y: 174 })}
      ${fanReading(view, m, "supplyFan", [116, 342, 110, 144], { x: 170, y: 359 })}
      ${fanReading(view, m, "exhaustFan", [456, 226, 130, 154], { x: 520, y: 356 })}
      ${humidityLabel(view, m, [102, 206, 66, 44], { x: 164, y: 224, anchor: "end" })}
      ${heaterLabel(view, m, [40, 288, 208, 52], { x: 130, y: 305, anchor: "start" })}
    </g>
  </svg>`;
}
