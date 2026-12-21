import { nothing, svg, type TemplateResult } from "lit";
import type { Key } from "../entities.ts";
import type { Texts } from "../i18n.ts";
import type { Fan, Reading, Temperature } from "../reading.ts";
import type { Side } from "../types.ts";
import { tempColor } from "./colors.ts";

export interface View {
  r: Reading;
  x: Texts;
  /** Days to the next filter change; negative when overdue. */
  filterDays?: number;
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
    end: left ? "start" : "end",
  };
}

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

/** The name of an air stream; narrow cards use the shorter one in larger type. */
export function airName(x: Texts, air: "supply" | "extract" | "outside" | "exhaust", at: number, y: number, anchor = "middle") {
  return svg`<text class="name wide" text-anchor=${anchor} x=${at} y=${y}>${x.t(`air.${air}`)}</text>
    <text class="name narrow" text-anchor=${anchor} x=${at} y=${y}>${x.t(`air.${air}.short`)}</text>`;
}

/** The name of a part with its reading, if there is one. */
export const named = (name: string, reading: string) => (reading ? `${name} ${reading}` : name);

export function fanName(view: View, key: "supplyFan" | "exhaustFan"): string {
  const { percent, rpm } = view.r[key];
  const speed = [percent !== undefined && view.x.p(percent), rpm !== undefined && `${view.x.n(rpm)} rpm`];
  return named(view.x.t(key === "supplyFan" ? "fan.supply" : "fan.exhaust"), speed.filter(Boolean).join(", "));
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
  return speed === 0 ? view.x.t("rotor.still") : view.x.t("rotor", { speed: view.x.p(speed) });
}

export const DEFS = svg`
  <linearGradient id="steel" x1="0" y1="0" x2="1" y2="1">
    <stop offset="0" stop-color="var(--fnc-steel)"></stop><stop offset="1" stop-color="var(--fnc-steel-dark)"></stop>
  </linearGradient>`;
