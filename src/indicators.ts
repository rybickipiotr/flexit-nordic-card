import type { Key } from "./entities.ts";
import type { Texts } from "./localize.ts";
import type { Reading } from "./reading.ts";
import type { CardConfig } from "./types.ts";

export type Tone = "good" | "warning" | "alert";

/** A percentage with its colour, the same on the drawing and next to it. */
export interface Level {
  percent: number;
  tone: Tone;
}

export interface Levels {
  humidity?: Level;
  /** Like a battery: a new filter has 100%, a used one 0%. */
  filter?: Level;
}

/** All the ranges of a value, for a bar on which one can see how far the next range is. */
export interface Scale {
  zones: { tone: Tone; from: number; to: number; /** The value is in this one. */ on: boolean }[];
  /** The limits that have a number. */
  limits: number[];
  at: number;
}

export interface Indicator {
  key: "humidity" | "filter" | "power";
  /** The entity behind the value; the power entity comes from the configuration. */
  entity?: Key;
  name: string;
  value: string;
  /** Colour of the whole indicator. */
  tone?: Tone;
  /** Length of the bar, 0-100. */
  percent?: number;
  /** Instead of the bar. */
  scale?: Scale;
  note?: string;
}

const HOURS_PER_MONTH = 732;

/** The standard of Flexit, half a year. */
const FILTER_PERIOD = 4380;

function filterPeriod({ filterPeriod: period }: Reading, { filter_months: months }: CardConfig): number {
  if (months && months > 0) return months * HOURS_PER_MONTH;
  return period && period > 0 ? period : FILTER_PERIOD;
}

export function filterLimits(config: CardConfig): { warning: number; alert: number } {
  const alert = config.filter_alert_days ?? 0;
  return { warning: config.filter_warning_days ?? Math.max(30, alert), alert };
}

function filterTone(days: number, config: CardConfig): Tone {
  const { warning, alert } = filterLimits(config);
  if (days > warning) return "good";
  return days > alert ? "warning" : "alert";
}

/**
 * From the lowest to the highest. Flexit calls 30-50% the best for a home, and the health authorities
 * of Norway and the EPA accept air between 20 and 60%.
 */
export function humidityLimits(config: CardConfig): [alertBelow: number, warningBelow: number, warningAbove: number, alertAbove: number] {
  const { humidity_alert_below, humidity_warning_below, humidity_warning_above, humidity_alert_above } = config;
  return [
    humidity_alert_below ?? Math.min(20, humidity_warning_below ?? 20),
    humidity_warning_below ?? Math.max(30, humidity_alert_below ?? 30),
    humidity_warning_above ?? Math.min(50, humidity_alert_above ?? 50),
    humidity_alert_above ?? Math.max(60, humidity_warning_above ?? 60),
  ];
}

function humidityTone(percent: number, config: CardConfig): Tone {
  const [alertBelow, warningBelow, warningAbove, alertAbove] = humidityLimits(config);
  // The colour has to agree with the number on the card, which has no decimals.
  const shown = Math.round(percent);
  if (shown < alertBelow || shown > alertAbove) return "alert";
  return shown < warningBelow || shown > warningAbove ? "warning" : "good";
}

/** Two numbers that are closer than this would touch on a phone. */
const LIMIT_GAP = 8;

function humidityScale({ percent, tone }: Level, config: CardConfig): Scale {
  const at = Math.round(percent);
  const limits = humidityLimits(config).map((limit) => Math.min(100, Math.max(0, limit)));
  const edges = [0, ...limits, 100];
  const tones: Tone[] = ["alert", "warning", "good", "warning", "alert"];
  const zones = tones
    .map((zone, i) => ({ tone: zone, from: edges[i]!, to: edges[i + 1]! }))
    .filter(({ from, to }) => from < to)
    .map((zone) => ({ ...zone, on: zone.tone === tone && zone.from <= at && at <= zone.to }));
  const numbers: number[] = [];
  for (const { from } of zones.slice(1)) {
    if (from - (numbers.at(-1) ?? -LIMIT_GAP) >= LIMIT_GAP) numbers.push(from);
  }
  return { zones, limits: numbers, at };
}

export function levels(r: Reading, config: CardConfig): Levels {
  const { humidity, filterHours } = r;
  const period = filterPeriod(r, config);
  const left = filterHours === undefined ? undefined : period - filterHours;
  return {
    humidity: humidity === undefined ? undefined : { percent: humidity, tone: humidityTone(humidity, config) },
    filter: left === undefined
      ? undefined
      // Not the whole days, because the last one that has begun still counts.
      : { percent: Math.max(0, (left / period) * 100), tone: filterTone(left / 24, config) },
  };
}

export function indicators(r: Reading, config: CardConfig, x: Texts): Indicator[] {
  const list: Indicator[] = [];
  const { humidity, filter } = levels(r, config);
  if (humidity) {
    list.push({
      key: "humidity",
      entity: "humidity",
      name: x.t("indicator.humidity"),
      value: x.p(humidity.percent),
      ...humidity,
      scale: humidityScale(humidity, config),
    });
  }
  if (filter) {
    const period = filterPeriod(r, config);
    const used = r.filterHours!;
    list.push({
      key: "filter",
      entity: "filterHours",
      name: x.t("indicator.filter"),
      value: x.p(filter.percent),
      ...filter,
      note: x.t(used > period ? "filter.overdue" : "filter.used", { used: x.time(used), period: x.time(period) }),
    });
  }
  if (r.powerW !== undefined) list.push({ key: "power", name: x.t("indicator.power"), value: x.watts(r.powerW) });
  return list;
}
