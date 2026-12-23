import { nothing, svg, type TemplateResult } from "lit";
import type { Side } from "../types.ts";
import {
  airCycle, coil, cornerLabel, DEFS, drawer, duct, fan, fanReading, filterLabels, heaterLabel, humidityLabel, mirror, rotor,
  ROTOR_DEFS, rotorLabel, stream, type View,
} from "./parts.ts";

/**
 * Cabinets with the ducts on both sides, the outdoor ones on the right: Nordic CL2, CL3 and CL4 for a ceiling
 * and Nordic L6 for an attic. Places of the ducts and the parts as in the installation instructions.
 * In a ceiling unit the streams change their height in the rotor, in an attic unit they go straight.
 */
const TOP = 165;
const BOTTOM = 325;
const FILTER = 118;
const FAN = 104;

export const ceiling = (side: Side, view: View) => flat(side, view, { outside: TOP, exhaust: BOTTOM, hood: true });
export const attic = (side: Side, view: View) => flat(side, view, { outside: BOTTOM, exhaust: TOP, hood: false });

function flat(side: Side, view: View, { outside, exhaust, hood }: { outside: number; exhaust: number; hood: boolean }): TemplateResult {
  const { r, x } = view;
  const m = mirror(side);
  const inwards = airCycle(r.supplyFan);
  const outwards = airCycle(r.exhaustFan);
  const right = (at: number) => 620 - at;
  /** The fan stands on the wall of its half, so there is room for its reading in the middle of the cabinet. */
  const reading = (y: number) => (y === TOP ? y + 77 : y - 79);

  return svg`<svg viewBox="0 0 620 452" part="drawing">
    <defs>${DEFS}${ROTOR_DEFS}</defs>
    <g transform=${m.transform}>
      ${[TOP, BOTTOM].map((y) => svg`<g transform="translate(0 ${y}) rotate(-90)">${duct(0, 35, 12, 44)}</g>
        <g transform="translate(620 ${y}) rotate(90)">${duct(0, 35, 12, 44)}</g>`)}
      ${hood ? svg`<g transform="translate(400 0) scale(1 -1)">${duct(0, 22, -404, -376)}</g>` : nothing}
      <rect class="cabinet" x="34" y="70" width="552" height="314" rx="6" fill="url(#steel)"></rect>
      <rect x="46" y="82" width="528" height="290" rx="3" fill="var(--fnc-inside)"></rect>

      ${stream(`M46 ${TOP}H268`, r.temps.extract, outwards)}
      ${stream(`M352 ${exhaust}H574`, r.temps.exhaust, outwards)}
      ${stream(`M574 ${outside}H352`, r.temps.outside, inwards)}
      ${stream(`M268 ${BOTTOM}H46`, r.temps.supply, inwards)}

      <g transform="translate(46.65 -48.25) scale(.85)">${rotor(r.rotor)}</g>
      ${plate(FAN, BOTTOM)}${fan(FAN, BOTTOM, r.supplyFan)}
      ${plate(right(FAN), exhaust)}${fan(right(FAN), exhaust, r.exhaustFan)}
      <g transform="translate(120 11)">${coil(r.heater)}</g>
      ${drawer(FILTER, TOP - 28)}${drawer(right(FILTER), outside - 28)}
      ${r.rotor === undefined ? nothing : svg`<rect class="display" x="250" y="88" width="120" height="36" rx="4"></rect>`}
    </g>
    <!-- labels -->
    ${cornerLabel(view, m, "extract", { x: 14, y: 20 })}
    ${cornerLabel(view, m, "supply", { x: 14, y: 410 })}
    ${cornerLabel(view, m, "outside", { x: 606, y: outside === TOP ? 20 : 410, anchor: "end" })}
    ${cornerLabel(view, m, "exhaust", { x: 606, y: exhaust === TOP ? 20 : 410, anchor: "end" })}
    ${hood ? svg`<text class="note wide" x=${m.x(400)} y="430">${x.t("mode.hood")}</text>` : nothing}
    ${filterLabels(view, m, [FILTER, TOP - 28], [right(FILTER), outside - 28])}
    <g class="light">
      ${rotorLabel(view, m, [250, 88, 120, 274], { x: 310, y: 112 })}
      ${fanReading(view, m, "supplyFan", [58, 222, 92, 150], { x: FAN, y: reading(BOTTOM) })}
      ${fanReading(view, m, "exhaustFan", [470, exhaust === TOP ? 112 : 222, 90, 150], { x: right(FAN), y: reading(exhaust) })}
      ${humidityLabel(view, m, [180, 92, 64, 46], { x: 212, y: 112 })}
      ${heaterLabel(view, m, [155, 254, 90, 100], { x: 200, y: 271 })}
    </g>
  </svg>`;
}

const plate = (x: number, y: number) => svg`<rect class="plate" x=${x - 46} y=${y - 49} width="92" height="96"></rect>`;
