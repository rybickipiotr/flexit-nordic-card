import type { Key } from "./entities.ts";
import type { TextKey, Texts } from "./i18n.ts";
import type { Reading } from "./reading.ts";
import type { CardConfig } from "./types.ts";

export type Tone = "good" | "warning" | "alert";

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
  /** Position of the mark on the bar, 0-100. */
  mark?: number;
  note?: string;
  /** Shown on request only, because it is easy to misread. */
  detail?: string;
}

const HOURS_PER_MONTH = 732;
/** Below this difference between indoor and outdoor air the efficiency is mostly sensor error. */
const MIN_DIFFERENCE_K = 3;
/** The supply temperature, not the heat recovery, limits a rotor slower than this. */
const SLOW_ROTOR = 30;

export function filterMonths(config: Pick<CardConfig, "filter_months">): number {
  return config.filter_months && config.filter_months > 0 ? config.filter_months : 12;
}

type FilterDays = Pick<CardConfig, "filter_warning_days" | "filter_alert_days">;

export function filterLimits(config: FilterDays): { warning: number; alert: number } {
  const alert = config.filter_alert_days ?? 0;
  return { warning: config.filter_warning_days ?? Math.max(30, alert), alert };
}

function filterTone(days: number, config: FilterDays): Tone {
  const { warning, alert } = filterLimits(config);
  if (days > warning) return "good";
  return days > alert ? "warning" : "alert";
}

/** Negative when the change is overdue. */
export function filterDays(hours: number, months: number): number {
  return Math.floor((months * HOURS_PER_MONTH - hours) / 24);
}

export function indicators(r: Reading, config: CardConfig, x: Texts): Indicator[] {
  const list: Indicator[] = [];
  if (r.humidity !== undefined) {
    const setpoint = r.humiditySetpoint;
    list.push({
      key: "humidity",
      entity: "humidity",
      name: x.t("humidity"),
      value: x.p(r.humidity),
      percent: r.humidity,
      mark: setpoint,
      note: setpoint === undefined ? undefined : x.t("humidity.mark", { setpoint: x.p(setpoint) }),
    });
  }
  if (r.efficiency !== undefined) {
    list.push({ key: "efficiency", entity: "efficiency", name: x.t("efficiency"), ...efficiency(r, r.efficiency, x) });
  }
  if (r.filterHours !== undefined) {
    const months = filterMonths(config);
    const period = months * HOURS_PER_MONTH;
    const left = period - r.filterHours;
    const percent = (left / period) * 100;
    list.push({
      key: "filter",
      entity: "filterHours",
      name: x.t("filter"),
      // Not the whole days, because the last one that has begun still counts.
      tone: filterTone(left / 24, config),
      value: left < 0 ? x.t("filter.overdue") : x.p(percent),
      // An empty bar would have no colour just when the filter is overdue.
      percent: left < 0 ? 100 : percent,
      note: x.t("filter.used", { used: duration(r.filterHours, x), period: duration(period, x) }),
    });
  }
  if (r.powerW !== undefined) list.push({ key: "power", name: x.t("power"), value: x.watts(r.powerW) });
  return list;
}

export function filterText(days: number, x: Texts): string {
  if (days < 0) return x.t("filter.overdue");
  return daysText(days, x);
}

function daysText(days: number, x: Texts): string {
  return days === 1 ? x.t("filter.day") : x.t("filter.days", { days: x.n(days) });
}

function duration(hours: number, x: Texts): string {
  const whole = Math.round(hours);
  const days = Math.floor(whole / 24);
  const rest = whole % 24;
  const parts = [days ? daysText(days, x) : "", rest || !days ? x.t("filter.hours", { hours: x.n(rest) }) : ""];
  return parts.filter(Boolean).join(" ");
}

function rotorNote(speed: number | undefined): TextKey {
  if (speed === 0) return "efficiency.rotor.still";
  return speed !== undefined && speed < SLOW_ROTOR ? "efficiency.rotor" : "efficiency.note";
}

function efficiency(r: Reading, value: number, x: Texts): Pick<Indicator, "value" | "percent" | "note" | "detail"> {
  const { outside, extract, supply } = r.temps;
  const difference = outside && extract && extract.c - outside.c;

  if (r.still) return { value: "–", note: x.t("efficiency.still") };
  if (r.heaterW) return { value: "–", note: x.t("efficiency.heater") };
  if (difference !== undefined && difference < MIN_DIFFERENCE_K) return { value: "–", note: x.t("efficiency.warm") };

  return {
    value: x.p(value),
    percent: value,
    note: x.t(rotorNote(r.rotor)),
    detail:
      difference && supply
        ? x.t("efficiency.supply", { value: x.p(((supply.c - outside.c) / difference) * 100) })
        : undefined,
  };
}
