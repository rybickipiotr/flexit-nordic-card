import { nothing, svg, type TemplateResult } from "lit";
import type { Key } from "../entities.ts";
import type { Levels } from "../indicators.ts";
import type { Texts } from "../localize.ts";
import type { Fan, Reading, Temperature } from "../reading.ts";
import type { Side } from "../types.ts";
import { tempColor } from "./colors.ts";

export interface View {
  r: Reading;
  x: Texts;
  levels: Levels;
  /** Opens the details of an entity. */
  tap(key: Key): void;
}

export const WIDTH = 620;

/**
 * Drawings are made for a right-hand unit. A left-hand unit is its mirror image,
 * but text must stay readable, so labels are placed one by one.
 */
export function mirror(side: Side) {
  const left = side === "left";
  return {
    transform: left ? `translate(${WIDTH} 0) scale(-1 1)` : "",
    x: (x: number) => (left ? WIDTH - x : x),
    /** An invisible area that reacts to taps, given for a right-hand unit. */
    area: (x: number, y: number, width: number, height: number) =>
      svg`<rect class="area" x=${left ? WIDTH - x - width : x} y=${y} width=${width} height=${height}></rect>`,
    start: left ? "end" : "start",
    middle: "middle",
    end: left ? "start" : "end",
  } as const;
}
export type Mirror = ReturnType<typeof mirror>;

/** Seconds for one cycle of an animation, or undefined when the part stands still. */
function cycle(speed: number | undefined, seconds: number): string | undefined {
  return speed ? (seconds / speed).toFixed(2) : undefined;
}

/** About the speed at full power, for units that report only a percentage. */
const RPM_PER_PERCENT = 40;

export const fanCycle = ({ rpm, percent }: Fan) =>
  cycle(rpm ?? (percent === undefined ? undefined : percent * RPM_PER_PERCENT), 1300);
export const airCycle = ({ rpm, percent }: Fan) =>
  cycle(percent ?? (rpm === undefined ? undefined : rpm / RPM_PER_PERCENT), 56);
export const rotorCycle = (speed: number | undefined, seconds: number) => cycle(speed, seconds);

/**
 * A part that opens the details of its entity. The content starts with its area.
 * A screen reader hears only the name, so it has to include the reading.
 */
export function tappable(view: View, key: Key, name: string, content: unknown): TemplateResult {
  const open = () => view.tap(key);
  const onKey = (event: KeyboardEvent) => {
    if (event.key !== "Enter" && event.key !== " ") return;
    event.preventDefault();
    open();
  };
  return svg`<g class="tap" role="button" tabindex="0" aria-label="${name}" @click=${open} @keydown=${onKey}>${content}</g>`;
}

export function stream(path: string, temperature: Temperature | undefined, seconds: string | undefined, front = false) {
  const color = temperature ? tempColor(temperature.c) : "var(--fnc-duct)";
  return svg`${front ? svg`<path class="gap" d=${path}></path>` : nothing}
    <path class="air" d=${path} stroke=${color}></path>
    ${seconds ? svg`<path class="flow" d=${path} style="animation-duration:${seconds}s"></path>` : nothing}`;
}

const BLADES =
  "M0 0C8 -14 6 -28 -4 -35C-16 -30 -14 -14 0 0ZM0 0C16 -1 27 -12 28 -24C16 -31 5 -17 0 0ZM0 0C10 13 25 15 35 7C33 -7 17 -10 0 0Z" +
  "M0 0C-8 14 -6 28 4 35C16 30 14 14 0 0ZM0 0C-16 1 -27 12 -28 24C-16 31 -5 17 0 0ZM0 0C-10 -13 -25 -15 -35 -7C-33 7 -17 10 0 0Z";

export function fan(x: number, y: number, speed: Fan) {
  const seconds = fanCycle(speed);
  const blades = svg`<path d=${BLADES} fill="#dfe4e8"></path>`;
  return svg`<g transform="translate(${x} ${y}) scale(.86 1)">
    <circle r="43" fill="#20252a" stroke="url(#steel)" stroke-width="5"></circle>
    ${seconds ? svg`<g class="spin fan" style="animation-duration:${seconds}s">${blades}</g>` : blades}
    <circle r="8" fill="#6d767d"></circle>
  </g>`;
}

export function airName(x: Texts, air: "supply" | "extract" | "outside" | "exhaust", at: number, y: number, anchor = "middle") {
  return svg`<text text-anchor=${anchor} x=${at} y=${y}>${x.t(`air.${air}`)}</text>`;
}

/** The name of a part with its reading, if there is one. */
export const named = (name: string, reading: string) => (reading ? `${name} ${reading}` : name);

export function fanName(view: View, key: "supplyFan" | "exhaustFan"): string {
  const { percent, rpm } = view.r[key];
  const speed = [percent !== undefined && view.x.p(percent), rpm !== undefined && `${view.x.n(rpm)} rpm`];
  return named(view.x.t(key === "supplyFan" ? "drawing.supply_fan" : "drawing.exhaust_fan"), speed.filter(Boolean).join(", "));
}

export function fanLabel(view: View, key: "supplyFan" | "exhaustFan", x: number, y: number) {
  const { percent, rpm } = view.r[key];
  if (percent === undefined && rpm === undefined) return nothing;
  const main = percent === undefined ? `${view.x.n(rpm!)} rpm` : view.x.p(percent);
  return svg`<text class="value" x=${x} y=${y}>${main}</text>
    ${percent !== undefined && rpm !== undefined
      ? svg`<text class="small wide" x=${x} y=${y + 18}>${view.x.n(rpm)} rpm</text>`
      : nothing}`;
}

export function temperatureText(view: View, temperature: Temperature | undefined): string {
  return temperature ? `${view.x.n(temperature.value, 1)}°` : "";
}

export function rotorText(view: View): string {
  const speed = view.r.rotor;
  if (speed === undefined) return "";
  return speed === 0 ? view.x.t("drawing.rotor_still") : view.x.t("drawing.rotor", { speed: view.x.p(speed) });
}

const DRUM = "M278 210A34 135 0 0 0 278 480H345A34 135 0 0 0 345 210Z";
const RIBS = Array.from({ length: 15 }, (_, i) => `M240 ${190 + i * 20}H350`).join("");
const SPOKES = Array.from({ length: 12 }, (_, i) => {
  const angle = (i * Math.PI) / 6;
  return `M0 0L${Math.round(130 * Math.cos(angle))} ${Math.round(130 * Math.sin(angle))}`;
}).join("");
/** Its middle is at 80, 314. */
const COIL = "M49 296H105A9 9 0 0 1 105 314H57A9 9 0 0 0 57 332H111";

export const DEFS = svg`
  <linearGradient id="steel" x1="0" y1="0" x2="1" y2="1">
    <stop offset="0" stop-color="var(--fnc-steel)"></stop><stop offset="1" stop-color="var(--fnc-steel-dark)"></stop>
  </linearGradient>`;

/** What the rotor needs. */
export const ROTOR_DEFS = svg`
  <linearGradient id="drum" x1="0" y1="0" x2="0" y2="1">
    <stop offset="0" stop-color="#000" stop-opacity=".45"></stop>
    <stop offset=".35" stop-color="#fff" stop-opacity=".3"></stop>
    <stop offset="1" stop-color="#000" stop-opacity=".5"></stop>
  </linearGradient>
  <clipPath id="drum-shape"><path d=${DRUM}></path></clipPath>`;

export function coil(heater: Reading["heater"]) {
  if (heater === undefined) return nothing;
  return svg`${heater === "heating" ? svg`<path class="glow" d=${COIL}></path>` : nothing}
    <path class="coil case" d=${COIL}></path>
    <path class="coil ${heater}" d=${COIL}></path>`;
}

type Air = "supply" | "extract" | "outside" | "exhaust";
type Area = [x: number, y: number, width: number, height: number];
/** Where a label stands on the drawing of a right-hand unit. */
interface Place {
  x: number;
  y: number;
  anchor?: "start" | "middle" | "end";
}

/** The name and the temperature above a duct on the top of a cabinet. */
export function ductLabel(view: View, m: Mirror, air: Air, x: number) {
  const { r, x: texts } = view;
  const temperature = temperatureText(view, r.temps[air]);
  return tappable(view, air, named(texts.t(`air.${air}`), temperature), svg`
    ${m.area(x - 52, 0, 104, 128)}${airName(texts, air, m.x(x), 20)}
    <g class="temps ${r.still ? "dim" : ""}"><text class="big" x=${m.x(x)} y="54">${temperature}</text></g>`);
}

/** The name and the temperature in a corner of the drawing, next to a duct on the side of a cabinet. */
export function cornerLabel(view: View, m: Mirror, air: Air, { x, y, anchor = "start" }: Place) {
  const { r, x: texts } = view;
  const temperature = temperatureText(view, r.temps[air]);
  return tappable(view, air, named(texts.t(`air.${air}`), temperature), svg`
    ${m.area(anchor === "start" ? x : x - 120, y - 20, 120, 60)}${airName(texts, air, m.x(x), y, m[anchor])}
    <g class="temps ${r.still ? "dim" : ""}"><text class="big" text-anchor=${m[anchor]} x=${m.x(x)} y=${y + 32}>${temperature}</text></g>`);
}

/** The labels of both filters, given the middle and the top of their drawers. */
export function filterLabels(view: View, m: Mirror, extract: [x: number, y: number], supply: [x: number, y: number]) {
  const { x } = view;
  return svg`${tappable(view, "filterHours", x.t("filter.extract"), svg`
      ${m.area(extract[0] - 54, extract[1], 108, 56)}<text class="dark" x=${m.x(extract[0])} y=${extract[1] + 40}>${x.t("indicator.filter")}</text>`)}
    ${tappable(view, "filterHours", filterName(view), svg`
      ${m.area(supply[0] - 54, supply[1], 108, 56)}${filterLabel(view, m.x(supply[0]), supply[1])}`)}`;
}

export function fanReading(view: View, m: Mirror, key: "supplyFan" | "exhaustFan", area: Area, { x, y }: Place) {
  return tappable(view, key, fanName(view, key), svg`${m.area(...area)}${fanLabel(view, key, m.x(x), y)}`);
}

export function rotorLabel(view: View, m: Mirror, area: Area, { x, y }: Place) {
  if (view.r.rotor === undefined) return nothing;
  return tappable(view, "rotor", rotorText(view), svg`${m.area(...area)}<text class="mid" x=${m.x(x)} y=${y}>${rotorText(view)}</text>`);
}

export function humidityLabel(view: View, m: Mirror, area: Area, { x, y, anchor = "middle" }: Place) {
  const { r: { humidity }, x: texts, levels } = view;
  if (humidity === undefined) return nothing;
  return tappable(view, "humidity", named(texts.t("indicator.humidity"), texts.p(humidity)), svg`
    ${m.area(...area)}<g class="tone ${levels.humidity!.tone}">
      <text class="small wide" text-anchor=${m[anchor]} x=${m.x(x)} y=${y}>RH</text>
      <text class="mid" text-anchor=${m[anchor]} x=${m.x(x)} y=${y + 19}>${texts.p(humidity)}</text>
    </g>`);
}

/** The name can be left out where there is no room for it. */
export function heaterLabel(view: View, m: Mirror, area: Area, { x, y, anchor = "middle" }: Place, withName = true) {
  const { r, x: texts } = view;
  if (r.heaterW === undefined) return nothing;
  const value = y + (withName ? 18 : 0);
  return tappable(view, "heater", named(texts.t("drawing.heater"), heaterText(view)), svg`
    ${m.area(...area)}${withName ? svg`<text class="small wide" text-anchor=${m[anchor]} x=${m.x(x)} y=${y}>${texts.t("drawing.heater")}</text>` : nothing}
    ${r.heater === "off"
      ? svg`<text class="mid wide" text-anchor=${m[anchor]} x=${m.x(x)} y=${value}>${texts.t("drawing.heater_off")}</text>
          <text class="mid narrow" text-anchor=${m[anchor]} x=${m.x(x)} y=${value}>${texts.t("drawing.heater_off_short")}</text>`
      : svg`<text class="mid" text-anchor=${m[anchor]} x=${m.x(x)} y=${value}>${texts.watts(r.heaterW)}</text>`}`);
}

const heaterText = ({ r, x }: View) => (r.heater === "off" ? x.t("drawing.heater_off") : x.watts(r.heaterW!));

const filterName = ({ levels: { filter }, x }: View) => named(x.t("filter.supply"), filter ? x.p(filter.percent) : "");

function filterLabel({ levels: { filter }, x }: View, at: number, y: number) {
  const name = x.t("indicator.filter");
  if (!filter) return svg`<text class="dark" x=${at} y=${y + 40}>${name}</text>`;
  const percent = x.p(filter.percent);
  // On a dark display, because yellow and green cannot be read on steel.
  return svg`<rect class="display" x=${at - 48} y=${y + 19} width="96" height="31" rx="4"></rect>
    <g class="tone ${filter.tone}"><text class="mid wide" x=${at} y=${y + 40}>${name} ${percent}</text>
      <text class="mid narrow" x=${at} y=${y + 42}>${percent}</text></g>`;
}

/** A short duct on the top of a cabinet, seen from slightly above. */
export function duct(x: number, radius: number, top: number, bottom: number) {
  const [left, right] = [x - radius, x + radius];
  return svg`<path d="M${left} ${top}V${bottom}A${radius} 9 0 0 0 ${right} ${bottom}V${top}Z" fill="url(#steel)"></path>
    <path d="M${left} ${top + 12}A${radius} 9 0 0 0 ${right} ${top + 12}" fill="none" stroke="#6d767d" stroke-width="2"></path>
    <ellipse cx=${x} cy=${top} rx=${radius} ry="9" fill="var(--fnc-duct)" stroke="#eceff1" stroke-width="2"></ellipse>`;
}

/** A filter. */
export function drawer(x: number, y: number) {
  return svg`<rect class="plate" x=${x - 54} y=${y} width="108" height="56" rx="3"></rect>
    <rect x=${x - 20} y=${y + 6} width="40" height="8" rx="4" fill="#7b848b"></rect>`;
}

/** A wheel 270 high, seen from the side, with its middle at 311, 345. */
export function rotor(speed: number | undefined) {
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
