import type { TextKey, Texts } from "./i18n.ts";
import type { Reading } from "./reading.ts";

export type Severity = "none" | "info" | "warning" | "alert";

export interface Headline {
  severity: Severity;
  title: string;
  text?: string;
  /** Shown below the headline, because it does not explain what the unit does now. */
  filter?: string;
}

/** Plant states that are not listed here are shown as a warning, by name only. */
const SEVERITY: Record<string, Severity> = {
  alarm_protection: "alert",
  emergency_off: "alert",
  frost_water: "alert",
  smoke_extract_exhaust: "alert",
  smoke_extract_supply: "alert",
  smoke_extract_supply_exhaust: "alert",
  dehumidification_setpoint: "info",
  dehumidification_slope: "info",
  free_cooling: "info",
  deicing_exhaust_temperature: "info",
  deicing_fan: "info",
  deicing_heat_exchanger: "info",
  air_quality_control: "info",
  startup: "none",
  power_up: "none",
};

/** Says what the unit does and why, using only what it reports. */
export function headline(r: Reading, x: Texts): Headline {
  return { ...reason(r, x), filter: r.filterDirty ? x.t("status.filter") : undefined };
}

function reason(r: Reading, x: Texts): Omit<Headline, "filter"> {
  const plant = r.plantState;
  const severity = plant === undefined ? undefined : (SEVERITY[plant] ?? "warning");

  if (!r.online) return { severity: "alert", title: x.t("status.offline"), text: x.t("status.offline.text") };
  if (severity === "alert") return { severity, title: r.plantText! };
  if (r.off) return { severity: "alert", title: x.t("status.off"), text: x.t("status.off.text") };
  if (plant !== undefined && plant !== "normal_operation") {
    return { severity: severity!, title: r.plantText!, text: explain(plant, r, x) };
  }
  if (plant === undefined && r.freeCooling) {
    return { severity: "info", title: x.t("status.cooling"), text: explain("free_cooling", r, x) };
  }
  if (plant === undefined && r.slope) {
    return { severity: "info", title: x.t("status.dehumidifying"), text: explain("dehumidification_slope", r, x) };
  }
  if (r.preset === "fireplace") {
    const { supply, extract } = r.setpoints.fireplace ?? {};
    return {
      severity: "info",
      title:
        r.fireplaceMinutes === undefined
          ? x.t("status.fireplace")
          : x.t("status.fireplace.time", { minutes: x.n(r.fireplaceMinutes) }),
      text: supply && extract && supply > extract ? x.t("status.fireplace.text") : undefined,
    };
  }
  if (r.hood) return { severity: "info", title: x.t("status.hood"), text: x.t("status.hood.text") };

  const modeKey = `mode.${r.preset}` as TextKey;
  const mode = r.preset && ["away", "home", "high"].includes(r.preset) ? x.t(modeKey) : undefined;
  if (plant === undefined) {
    // The unit does not say why it runs like this, so neither does the card.
    return mode
      ? { severity: "none", title: x.t("status.mode", { mode }), text: x.t("status.mode.text") }
      : { severity: "none", title: x.t("status.running") };
  }
  return {
    severity: "none",
    title: r.plantText!,
    text: [x.t("status.normal"), mode && x.t("status.normal.mode", { mode })].filter(Boolean).join(" "),
  };
}

function explain(plant: string, r: Reading, x: Texts): string | undefined {
  switch (plant) {
    case "dehumidification_slope":
      return join(
        x.t("status.slope"),
        r.dehumidificationMax !== undefined && x.t("status.slope.max", { max: x.n(r.dehumidificationMax) }),
      );
    case "dehumidification_setpoint":
      return r.humiditySetpoint === undefined
        ? x.t("status.setpoint")
        : x.t("status.setpoint.value", { setpoint: x.p(r.humiditySetpoint) });
    case "free_cooling":
      return join(
        r.freeCoolingTarget
          ? x.t("status.cooling.target", { target: x.n(r.freeCoolingTarget.value, r.freeCoolingTarget.value % 1 ? 1 : 0) })
          : x.t("status.cooling.text"),
        r.rotor === 0 && x.t("status.cooling.rotor"),
      );
    case "deicing_exhaust_temperature":
    case "deicing_fan":
    case "deicing_heat_exchanger":
      return x.t("status.deicing");
    case "air_quality_control":
      return x.t("status.air");
    default:
      return undefined;
  }
}

function join(...parts: (string | false | undefined)[]): string {
  return parts.filter(Boolean).join(" ");
}
