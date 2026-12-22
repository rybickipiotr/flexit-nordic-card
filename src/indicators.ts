import type { Key } from "./entities.ts";
import type { TextKey, Texts } from "./localize.ts";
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

export interface Indicator {
  key: "humidity" | "efficiency" | "filter" | "power";
  /** The entity behind the value; the power entity comes from the configuration. */
  entity?: Key;
  name: string;
  value: string;
  /** Colour of the whole indicator. */
  tone?: Tone;
  /** Length of the bar, 0-100. */
  percent?: number;
  note?: string;
  /** Shown on request only, because it is easy to misread. */
  detail?: string;
}

const HOURS_PER_MONTH = 732;
/** Below this difference between indoor and outdoor air the efficiency is mostly sensor error. */
const MIN_DIFFERENCE_K = 3;
/** The supply temperature, not the heat recovery, limits a rotor slower than this. */
const SLOW_ROTOR = 30;

function filterPeriod({ filter_months: months }: CardConfig): number {
  return (months && months > 0 ? months : 12) * HOURS_PER_MONTH;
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

export function levels({ humidity, filterHours }: Reading, config: CardConfig): Levels {
  const period = filterPeriod(config);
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
    list.push({ key: "humidity", entity: "humidity", name: x.t("indicator.humidity"), value: x.p(humidity.percent), ...humidity });
  }
  if (r.efficiency !== undefined) {
    list.push({ key: "efficiency", entity: "efficiency", name: x.t("indicator.efficiency"), ...efficiency(r, r.efficiency, x) });
  }
  if (filter) {
    const period = filterPeriod(config);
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

/** Only when the supply temperature, and not the unit, holds the efficiency down. */
function rotorNote(speed: number | undefined): TextKey | undefined {
  if (speed === 0) return "efficiency.rotor_still";
  return speed !== undefined && speed < SLOW_ROTOR ? "efficiency.rotor_slow" : undefined;
}

function efficiency(r: Reading, value: number, x: Texts): Pick<Indicator, "value" | "percent" | "note" | "detail"> {
  const { outside, extract, supply } = r.temps;
  const difference = outside && extract && extract.c - outside.c;

  if (r.still) return { value: "–", note: x.t("efficiency.fans_still") };
  if (r.heaterW) return { value: "–", note: x.t("efficiency.heater") };
  if (difference !== undefined && difference < MIN_DIFFERENCE_K) return { value: "–", note: x.t("efficiency.warm") };

  const note = rotorNote(r.rotor);
  return {
    value: x.p(value),
    percent: value,
    note: note && x.t(note),
    detail:
      difference && supply
        ? x.t("efficiency.supply", { value: x.p(((supply.c - outside.c) / difference) * 100) })
        : undefined,
  };
}
