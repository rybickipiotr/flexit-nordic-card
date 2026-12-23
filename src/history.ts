import type { Hass } from "./types.ts";

/** States as the websocket API sends them, with the time in seconds. */
export type Raw = { s: string; lu: number }[];

export interface Point {
  t: number;
  v: number;
}

/** Parts of a line, with a break where the unit did not answer. */
export type Line = Point[][];

export interface Span {
  state: string;
  from: number;
  to: number;
}

export interface Power {
  from: number;
  to: number;
  w: number;
}

const MINUTE = 60_000;
/** Home Assistant stores only changes, so a longer silence means that the value stayed the same. */
const SILENCE = 5 * MINUTE;

const missing = (state: string) => state === "unavailable" || state === "unknown";

export function line(raw: Raw = [], start: number, end: number): Line {
  const parts: Line = [];
  let part: Point[] | undefined;
  const hold = (t: number) => {
    const last = part!.at(-1)!;
    if (t > last.t) part!.push({ t, v: last.v });
  };
  for (const { s, lu } of raw) {
    const t = Math.max(start, lu * 1000);
    const v = Number.parseFloat(s);
    if (missing(s) || !Number.isFinite(v)) {
      if (part) hold(t);
      part = undefined;
      continue;
    }
    if (!part) parts.push((part = []));
    else if (t - part.at(-1)!.t > SILENCE) hold(t - MINUTE);
    part.push({ t, v });
  }
  if (part) hold(end);
  return parts;
}

/** The value at a time, which is the last one reported before it. */
export function at(parts: Line, t: number): number | undefined {
  const part = parts.find((points) => points[0]!.t <= t && t <= points.at(-1)!.t);
  return part?.findLast((point) => point.t <= t)?.v;
}

export function spans(raw: Raw = [], start: number, end: number): Span[] {
  const found: Span[] = [];
  raw.forEach(({ s: state, lu }, i) => {
    if (missing(state)) return;
    const from = Math.max(start, lu * 1000);
    const next = raw[i + 1];
    const to = next ? Math.max(start, next.lu * 1000) : end;
    const last = found.at(-1);
    if (last?.state === state && last.to === from) last.to = to;
    else if (to > from) found.push({ state, from, to });
  });
  return found;
}

/** Marks the time when the unit was switched off, because it may report normal operation then; `keep` tells which states are still shown. */
export function cover(found: Span[], off: Span[], keep: (state: string) => boolean): Span[] {
  const result: Span[] = [];
  const add = (state: string, from: number, to: number) => {
    const last = result.at(-1);
    if (last?.state === state && last.to === from) last.to = to;
    else if (to > from) result.push({ state, from, to });
  };
  for (const { state, from, to } of found) {
    let start = from;
    for (const cut of keep(state) ? [] : off) {
      const [first, last] = [Math.max(start, cut.from), Math.min(to, cut.to)];
      if (last <= first) continue;
      add(state, start, first);
      add("off", first, last);
      start = last;
    }
    add(state, start, to);
  }
  return result;
}

/** The power of the heater, which holds until the next value. */
export function power(raw: Raw = [], start: number, end: number, unit: unknown): Power[] {
  return spans(raw, start, end).flatMap(({ state, from, to }) => {
    const value = Number.parseFloat(state);
    return Number.isFinite(value) ? { from, to, w: watts(value, unit) } : [];
  });
}

/** Rounded, because 0.0431 kW is not exactly 43.1 W in binary. */
export const watts = (value: number, unit: unknown): number => (unit === "kW" ? Math.round(value * 1e6) / 1e3 : value);

/** The next round number, for the top of a scale that begins at zero. */
export function roundUp(value: number): number {
  const digit = 10 ** Math.floor(Math.log10(value));
  return [1, 1.5, 2, 3, 5, 10].map((step) => Number((step * digit).toPrecision(2))).find((top) => top >= value)!;
}

export interface Axis {
  from: number;
  to: number;
  ticks: number[];
}

/** At most five steps, and never less than 10 degrees, so that a change of 0.2 does not look like a storm. */
export function axis(min: number, max: number): Axis {
  const spare = Math.max(0, 10 - (max - min)) / 2;
  const [low, high] = [min - spare, max + spare];
  for (const step of [5, 10, 20, 50]) {
    const from = Math.floor(low / step) * step;
    const to = Math.ceil(high / step) * step;
    const steps = Math.round((to - from) / step);
    if (steps <= 5) return { from, to, ticks: Array.from({ length: steps + 1 }, (_, i) => from + i * step) };
  }
  return { from: low, to: high, ticks: [low, high] };
}

/** The same for a percentage, which has nothing below 0 and above 100. */
export function percentAxis(min: number, max: number): Axis {
  const { from, to, ticks } = axis(min, max);
  return { from: Math.max(0, from), to: Math.min(100, to), ticks: ticks.filter((tick) => tick >= 0 && tick <= 100) };
}

/** Formats a time the way the user has chosen in Home Assistant. */
export function clock({ locale, config }: Hass): Intl.DateTimeFormat {
  const { language, time_format: format, time_zone: zone } = locale;
  const known = format === "system" ? undefined : language;
  const half = format === "12" || (format !== "24" && new Intl.DateTimeFormat(known, { hour: "numeric" }).resolvedOptions().hour12);
  return new Intl.DateTimeFormat(known, {
    hour: half ? "numeric" : "2-digit",
    minute: "2-digit",
    hourCycle: half ? "h12" : "h23",
    timeZone: zone === "server" ? config?.time_zone : undefined,
  });
}

/** Midnight, 6, 12 and 18 on the clock of the user. */
export function hours(start: number, end: number, time: Intl.DateTimeFormat): number[] {
  const local = new Intl.DateTimeFormat("en", {
    hour: "numeric", minute: "numeric", hourCycle: "h23", timeZone: time.resolvedOptions().timeZone,
  });
  const found: number[] = [];
  // Some time zones are a half or a quarter of an hour off.
  const step = 15 * MINUTE;
  for (let t = Math.ceil(start / step) * step; t <= end; t += step) {
    const [hour, minute] = local.formatToParts(t).filter(({ type }) => type !== "literal").map(({ value }) => Number(value));
    if (hour! % 6 === 0 && minute === 0) found.push(t);
  }
  return found;
}
