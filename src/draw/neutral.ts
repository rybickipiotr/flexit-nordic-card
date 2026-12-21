import { nothing, svg, type TemplateResult } from "lit";
import type { Side } from "../types.ts";
import {
  airCycle, airName, DEFS, fan, fanLabel, fanName, mirror, named, rotorText, stream, tappable, temperatureText, type View,
} from "./parts.ts";

/** A diagram of the four air streams for units without their own drawing. It does not look like any cabinet. */
const PATH = {
  extract: "M20 120H250",
  exhaust: "M370 120H600",
  outside: "M600 270H370",
  supply: "M250 270H20",
};
const LABEL = {
  extract: { x: 20, y: 56, anchor: "start" },
  exhaust: { x: 600, y: 56, anchor: "end" },
  outside: { x: 600, y: 322, anchor: "end" },
  supply: { x: 20, y: 322, anchor: "start" },
} as const;

export function neutral(side: Side, view: View): TemplateResult {
  const { r, x } = view;
  const m = mirror(side);
  const inwards = airCycle(r.supplyFan);
  const outwards = airCycle(r.exhaustFan);

  return svg`<svg viewBox="0 0 620 370" part="drawing">
    <defs>${DEFS}</defs>
    <g transform=${m.transform}>
      ${stream(PATH.extract, r.temps.extract, outwards)}
      ${stream(PATH.exhaust, r.temps.exhaust, outwards)}
      ${stream(PATH.outside, r.temps.outside, inwards)}
      ${stream(PATH.supply, r.temps.supply, inwards)}
      <rect class="plate" x="245" y="80" width="130" height="230" rx="8"></rect>
      <path d="M262 97L358 293M358 97L262 293" stroke="#7b848b" stroke-width="3"></path>
      ${fan(440, 120, r.exhaustFan)}${fan(180, 270, r.supplyFan)}
    </g>
    <!-- labels -->
    ${(["extract", "supply", "exhaust", "outside"] as const).map((air) => {
      const { x: at, y, anchor } = LABEL[air];
      return tappable(view, air, named(x.t(`air.${air}`), temperatureText(view, r.temps[air])), svg`
        ${m.area(anchor === "start" ? 20 : 480, y - 20, 120, 60)}${airName(x, air, m.x(at), y, m[anchor])}
        <g class="temps ${r.still ? "dim" : ""}"><text class="big" text-anchor=${m[anchor]} x=${m.x(at)} y=${y + 32}>${temperatureText(view, r.temps[air])}</text></g>`);
    })}
    ${tappable(view, "exhaustFan", fanName(view, "exhaustFan"), svg`${m.area(380, 76, 100, 134)}${fanLabel(view, "exhaustFan", m.x(440), 188)}`)}
    ${tappable(view, "supplyFan", fanName(view, "supplyFan"), svg`${m.area(142, 226, 100, 134)}${fanLabel(view, "supplyFan", m.x(180), 338)}`)}
    ${r.rotor === undefined ? nothing : tappable(view, "rotor", rotorText(view), svg`
      <rect class="display" x="252" y="176" width="116" height="38" rx="4"></rect>
      ${m.area(245, 80, 130, 230)}<text class="mid light" x="310" y="201">${rotorText(view)}</text>`)}
  </svg>`;
}
