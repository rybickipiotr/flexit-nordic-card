import type { Key } from "./entities.ts";
import type { TextKey, Texts } from "./i18n.ts";
import type { Reading } from "./reading.ts";
import type { CardConfig } from "./types.ts";

export interface Indicator {
  key: "humidity" | "efficiency" | "filter" | "power";
  /** The entity behind the value; the power entity comes from the configuration. */
  entity?: Key;
  name: string;
  value: string;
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
    const days = filterDays(r.filterHours, months);
    list.push({
      key: "filter",
      entity: "filterHours",
      name: x.t("filter"),
      value: filterText(days, x),
      percent: Math.min(100, (r.filterHours / period) * 100),
      note: x.t("filter.hours", { hours: x.n(r.filterHours), period: x.n(period) }),
    });
  }
  if (r.powerW !== undefined) list.push({ key: "power", name: x.t("power"), value: x.watts(r.powerW) });
  return list;
}

export function filterText(days: number, x: Texts): string {
  if (days < 0) return x.t("filter.overdue");
  return days === 1 ? x.t("filter.day") : x.t("filter.days", { days: x.n(days) });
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
