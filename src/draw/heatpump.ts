import { nothing, svg, type TemplateResult } from "lit";
import type { Side } from "../types.ts";
import {
  airCycle, coil, DEFS, drawer, duct, ductLabel, fan, fanReading, filterLabels, heaterLabel, humidityLabel, mirror, rotor, ROTOR_DEFS,
  rotorLabel, stream, type View,
} from "./parts.ts";

/**
 * EcoNordic W4, WH4 and WH4 XL: a ventilation unit next to a heat pump that stands on a water tank. The integration
 * reports only the ventilation, so the rest is closed. Order of the ducts and the parts as in the system diagram.
 */
const DUCT = { extract: 82, supply: 190, outside: 304, exhaust: 424 };
const FAN = 285;

const PATH = {
  extract: `M${DUCT.extract} 140V490H221`,
  exhaust: `M274 490H${DUCT.exhaust}V140`,
  outside: `M${DUCT.outside} 140V400H274`,
  supply: `M221 400H${DUCT.supply}V140`,
};

export function heatpump(side: Side, view: View): TemplateResult {
  const { r, x } = view;
  const m = mirror(side);
  const { outside, supply, extract, exhaust } = r.temps;
  const inwards = airCycle(r.supplyFan);
  const outwards = airCycle(r.exhaustFan);
  const display = (at: number, y: number, width: number, height: number) =>
    svg`<rect class="display" x=${at - width / 2} y=${y} width=${width} height=${height} rx="4"></rect>`;
  const blower = (at: number, speed: typeof r.supplyFan) => svg`
    <rect class="plate" x=${at - 47} y="236" width="94" height="142"></rect>${fan(at, FAN, speed)}
    ${speed.percent === undefined && speed.rpm === undefined ? nothing : display(at, 331, 84, 42)}`;

  return svg`<svg viewBox="0 0 620 596" part="drawing">
    <defs>${DEFS}${ROTOR_DEFS}</defs>
    <g transform=${m.transform}>
      <path d="M14 130L34 104H586L606 130Z" fill="var(--fnc-steel-dark)"></path>
      ${duct(DUCT.extract, 33, 74, 108)}${duct(DUCT.exhaust, 33, 74, 108)}${duct(580, 23, 82, 108)}
      ${duct(DUCT.supply, 37, 80, 116)}${duct(DUCT.outside, 37, 80, 116)}${duct(527, 26, 88, 116)}
      ${[30, 430, 498, 558].map((at) => svg`<rect x=${at} y="574" width="40" height="14" rx="3" fill="#50585f"></rect>`)}
      <rect class="cabinet" x="14" y="128" width="472" height="450" rx="6" fill="url(#steel)"></rect>
      <rect x="26" y="140" width="448" height="426" rx="3" fill="var(--fnc-inside)"></rect>
      <rect class="plate" x="490" y="128" width="116" height="196" rx="6"></rect>
      <rect class="plate" x="490" y="328" width="116" height="250" rx="6"></rect>
      <path d="M512 200H584M512 214H584M512 228H584M512 242H584M512 256H584" stroke="#7b848b" stroke-width="4" stroke-linecap="round"></path>

      ${stream(PATH.extract, extract, outwards)}
      ${stream(PATH.exhaust, exhaust, outwards)}
      ${stream(PATH.outside, outside, inwards)}
      ${stream(PATH.supply, supply, inwards)}

      <g transform="translate(247 445) scale(.62 .593) translate(-311 -345)">${rotor(r.rotor)}</g>
      ${blower(DUCT.supply, r.supplyFan)}${blower(DUCT.exhaust, r.exhaustFan)}
      <g transform="translate(${DUCT.supply - 80} -140)">${coil(r.heater)}</g>
      ${r.heater === undefined ? nothing : display(DUCT.supply, 200, 96, 28)}
      ${drawer(DUCT.extract, 146)}${drawer(DUCT.outside, 146)}
      ${r.rotor === undefined ? nothing : display(247, 527, 120, 32)}
    </g>
    <!-- labels -->
    ${(["extract", "supply", "outside", "exhaust"] as const).map((air) => ductLabel(view, m, air, DUCT[air]))}
    <text class="dark wide" x=${m.x(548)} y="170">${x.t("drawing.heat_pump")}</text>
    ${filterLabels(view, m, [DUCT.extract, 146], [DUCT.outside, 146])}
    <g class="light">
      ${rotorLabel(view, m, [187, 384, 120, 176], { x: 247, y: 549 })}
      <g class="boxed">
        ${fanReading(view, m, "supplyFan", [143, 236, 94, 142], { x: DUCT.supply, y: 351 })}
        ${fanReading(view, m, "exhaustFan", [377, 236, 94, 142], { x: DUCT.exhaust, y: 351 })}
      </g>
      ${humidityLabel(view, m, [102, 382, 62, 46], { x: 136, y: 402 })}
      ${heaterLabel(view, m, [142, 146, 96, 84], { x: DUCT.supply, y: 220 }, false)}
    </g>
  </svg>`;
}
