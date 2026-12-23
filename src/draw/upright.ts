import { nothing, svg, type TemplateResult } from "lit";
import type { Side } from "../types.ts";
import {
  airCycle, airName, DEFS, fan, fanLabel, fanName, mirror, named, rotorCycle, rotorText, stream, tappable, temperatureText, type View,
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

const DRUM = "M278 210A34 135 0 0 0 278 480H345A34 135 0 0 0 345 210Z";
const RIBS = Array.from({ length: 15 }, (_, i) => `M240 ${190 + i * 20}H350`).join("");
const SPOKES = Array.from({ length: 12 }, (_, i) => {
  const angle = (i * Math.PI) / 6;
  return `M0 0L${Math.round(130 * Math.cos(angle))} ${Math.round(130 * Math.sin(angle))}`;
}).join("");
const COIL = "M49 296H105A9 9 0 0 1 105 314H57A9 9 0 0 0 57 332H111";

export function upright(side: Side, view: View): TemplateResult {
  const { r, x } = view;
  const m = mirror(side);
  const { outside, supply, extract, exhaust } = r.temps;
  const inwards = airCycle(r.supplyFan);
  const outwards = airCycle(r.exhaustFan);

  return svg`<svg viewBox="0 0 620 520" part="drawing">
    <defs>
      ${DEFS}
      <linearGradient id="drum" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0" stop-color="#000" stop-opacity=".45"></stop>
        <stop offset=".35" stop-color="#fff" stop-opacity=".3"></stop>
        <stop offset="1" stop-color="#000" stop-opacity=".5"></stop>
      </linearGradient>
      <clipPath id="drum-shape"><path d=${DRUM}></path></clipPath>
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
      ${r.heater === undefined
        ? nothing
        : svg`${r.heater === "heating" ? svg`<path class="glow" d=${COIL}></path>` : nothing}
            <path class="coil case" d=${COIL}></path>
            <path class="coil ${r.heater}" d=${COIL}></path>`}
      ${drawer(DUCT.extract)}${drawer(DUCT.outside)}
      ${r.rotor === undefined ? nothing : svg`<rect class="display" x="250" y="146" width="120" height="44" rx="4"></rect>`}
    </g>
    <!-- labels -->
    ${(["supply", "extract", "outside", "exhaust"] as const).map((air) =>
      tappable(view, air, named(x.t(`air.${air}`), temperatureText(view, r.temps[air])), svg`
        ${m.area(DUCT[air] - 52, 0, 104, 128)}${airName(x, air, m.x(DUCT[air]), 20)}
        <g class="temps ${r.still ? "dim" : ""}"><text class="big" x=${m.x(DUCT[air])} y="54">${temperatureText(view, r.temps[air])}</text></g>`),
    )}
    <text class="note wide" x=${m.x(DUCT.hood)} y="68">${x.t("mode.hood")}</text>
    ${tappable(view, "filterHours", x.t("filter.extract"), svg`
      ${m.area(DUCT.extract - 54, 146, 108, 56)}<text class="dark" x=${m.x(DUCT.extract)} y="186">${x.t("indicator.filter")}</text>`)}
    ${tappable(view, "filterHours", filterName(view), svg`
      ${m.area(DUCT.outside - 54, 146, 108, 56)}${filterLabel(view, m.x(DUCT.outside))}`)}
    <g class="light">
      ${r.rotor === undefined ? nothing : tappable(view, "rotor", rotorText(view), svg`
        ${m.area(250, 146, 120, 334)}<text class="mid" x="310" y="174">${rotorText(view)}</text>`)}
      ${tappable(view, "supplyFan", fanName(view, "supplyFan"), svg`${m.area(116, 342, 110, 144)}${fanLabel(view, "supplyFan", m.x(170), 359)}`)}
      ${tappable(view, "exhaustFan", fanName(view, "exhaustFan"), svg`${m.area(456, 226, 130, 154)}${fanLabel(view, "exhaustFan", m.x(520), 356)}`)}
      ${r.humidity === undefined ? nothing : tappable(view, "humidity", named(x.t("indicator.humidity"), x.p(r.humidity)), svg`
        ${m.area(102, 206, 66, 44)}<g class="tone ${view.levels.humidity!.tone}">
          <text class="small wide" text-anchor=${m.end} x=${m.x(164)} y="224">RH</text>
          <text class="mid" text-anchor=${m.end} x=${m.x(164)} y="243">${x.p(r.humidity)}</text>
        </g>`)}
      ${r.heaterW === undefined ? nothing : tappable(view, "heater", named(x.t("drawing.heater"), heaterText(view)), svg`
        ${m.area(40, 288, 208, 52)}<text class="small wide" text-anchor=${m.start} x=${m.x(130)} y="305">${x.t("drawing.heater")}</text>
        ${r.heater === "off"
          ? svg`<text class="mid wide" text-anchor=${m.start} x=${m.x(130)} y="323">${x.t("drawing.heater_off")}</text>
              <text class="mid narrow" text-anchor=${m.start} x=${m.x(130)} y="323">${x.t("drawing.heater_off_short")}</text>`
          : svg`<text class="mid" text-anchor=${m.start} x=${m.x(130)} y="323">${x.watts(r.heaterW!)}</text>`}`)}
    </g>
  </svg>`;
}

const heaterText = ({ r, x }: View) => (r.heater === "off" ? x.t("drawing.heater_off") : x.watts(r.heaterW!));

const filterName = ({ levels: { filter }, x }: View) => named(x.t("filter.supply"), filter ? x.p(filter.percent) : "");

function filterLabel({ levels: { filter }, x }: View, at: number) {
  const name = x.t("indicator.filter");
  if (!filter) return svg`<text class="dark" x=${at} y="186">${name}</text>`;
  const percent = x.p(filter.percent);
  // On a dark display, because yellow and green cannot be read on steel.
  return svg`<rect class="display" x=${at - 48} y="165" width="96" height="31" rx="4"></rect>
    <g class="tone ${filter.tone}"><text class="mid wide" x=${at} y="186">${name} ${percent}</text>
      <text class="mid narrow" x=${at} y="188">${percent}</text></g>`;
}

/** The front row of ducts is lower and larger than the back row. */
function duct(x: number, radius: number, top: number, bottom: number) {
  const [left, right] = [x - radius, x + radius];
  return svg`<path d="M${left} ${top}V${bottom}A${radius} 9 0 0 0 ${right} ${bottom}V${top}Z" fill="url(#steel)"></path>
    <path d="M${left} ${top + 12}A${radius} 9 0 0 0 ${right} ${top + 12}" fill="none" stroke="#6d767d" stroke-width="2"></path>
    <ellipse cx=${x} cy=${top} rx=${radius} ry="9" fill="var(--fnc-duct)" stroke="#eceff1" stroke-width="2"></ellipse>`;
}

function drawer(x: number) {
  return svg`<rect class="plate" x=${x - 54} y="146" width="108" height="56" rx="3"></rect>
    <rect x=${x - 20} y="152" width="40" height="8" rx="4" fill="#7b848b"></rect>`;
}

function rotor(speed: number | undefined) {
  const ribs = rotorCycle(speed, 14);
  const turn = rotorCycle(speed, 60);
  const wheel = svg`<circle r="130" fill="none"></circle>
    <circle r="98" fill="none" stroke="#7b848b" stroke-width="3"></circle>
    <circle r="62" fill="none" stroke="#7b848b" stroke-width="3"></circle>
    <path d=${SPOKES} stroke="#7b848b" stroke-width="4"></path>`;
  return svg`<path class="rotor" d=${DRUM} fill="#9aa3aa"></path>
    <g clip-path="url(#drum-shape)">
      <path d=${RIBS} stroke="#59626a" stroke-width="3" class=${ribs ? "roll" : ""} style=${ribs ? `animation-duration:${ribs}s` : ""}></path>
    </g>
    <path d=${DRUM} fill="url(#drum)"></path>
    <g transform="translate(345 345) scale(.252 1)">
      <circle r="135" fill="#c3cad0" stroke="#59626a" stroke-width="5"></circle>
      ${turn ? svg`<g class="spin" style="animation-duration:${turn}s">${wheel}</g>` : wheel}
      <circle r="20" fill="#59626a"></circle>
    </g>`;
}
