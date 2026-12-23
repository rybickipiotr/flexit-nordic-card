import type { TextKey, Texts } from "./localize.ts";
import type { Reading } from "./reading.ts";

export type Severity = "none" | "info" | "warning" | "alert";

export interface Headline {
  severity: Severity;
  title: string;
  text?: string;
  /** Shown below the headline, because it does not explain what the unit does now. */
  filter?: string;
}

/**
 * The states of the plant, the same for Nordic and EcoNordic. States that differ only in the reason
 * share a name, and the sentence below it gives the reason. Any other state is a warning with the
 * name from Home Assistant.
 */
const STATES: Record<string, [Severity, TextKey]> = {
  normal_operation: ["none", "state.normal"],
  startup: ["none", "state.starting"],
  power_up: ["none", "state.starting"],
  dehumidification_setpoint: ["info", "state.dehumidifying"],
  dehumidification_slope: ["info", "state.dehumidifying"],
  free_cooling: ["info", "state.cooling"],
  air_quality_control: ["info", "state.air"],
  deicing_exhaust_temperature: ["info", "state.deicing"],
  deicing_fan: ["info", "state.deicing"],
  deicing_heat_exchanger: ["info", "state.deicing"],
  shutdown: ["warning", "state.stopping"],
  maintenance_shutdown: ["warning", "state.maintenance"],
  alarm_protection: ["alert", "state.alarm"],
  emergency_off: ["alert", "state.emergency"],
  frost_water: ["alert", "state.frost"],
  smoke_extract_exhaust: ["alert", "state.smoke"],
  smoke_extract_supply: ["alert", "state.smoke"],
  smoke_extract_supply_exhaust: ["alert", "state.smoke"],
  // Not a state of the plant: what the chart shows for the time when the ventilation was switched off.
  off: ["alert", "state.off"],
};

/** An alarm matters more than a unit that is switched off. */
export const isAlarm = (state: string): boolean => state !== "off" && STATES[state]?.[0] === "alert";

/** The name of a state of the plant, with the one from Home Assistant for a state that the card does not know. */
export function plantState(state: string, text: string, x: Texts): { severity: Severity; title: string } {
  const [severity, name] = STATES[state] ?? (["warning"] as const);
  return { severity, title: name ? x.t(name) : text };
}

/** Says what the unit does and why, using only what it reports. */
export function headline(r: Reading, x: Texts): Headline {
  return { ...reason(r, x), filter: r.filterDirty ? x.t("status.filter") : undefined };
}

function reason(r: Reading, x: Texts): Omit<Headline, "filter"> {
  if (!r.online) return { severity: "alert", title: x.t("state.offline"), text: x.t("status.offline_text") };

  // Without the plant state only some of the reasons are known.
  const plant = r.plantState ?? (r.freeCooling ? "free_cooling" : r.slope ? "dehumidification_slope" : undefined);
  const { severity, title } = plantState(plant ?? "", r.plantText ?? "", x);

  if (plant !== undefined && severity === "alert") return { severity, title };
  if (r.off) return { severity: "alert", title: x.t("state.off"), text: x.t("status.off_text") };
  if (plant !== undefined && plant !== "normal_operation") return { severity, title, text: explain(plant, r, x) };
  if (r.preset === "fireplace") {
    const { supply, extract } = r.fireplaceFans;
    return {
      severity: "info",
      title:
        r.fireplaceMinutes === undefined
          ? x.t("mode.fireplace")
          : x.t("state.fireplace_time", { minutes: x.n(r.fireplaceMinutes) }),
      text: supply && extract && supply > extract ? x.t("status.fireplace_text") : undefined,
    };
  }
  if (r.hood) return { severity: "info", title: x.t("mode.hood") };
  // A unit that does not report its state may have a reason that the card does not know.
  return { severity: "none", title: plant === undefined ? x.t("state.running") : title };
}

function explain(plant: string, r: Reading, x: Texts): string | undefined {
  switch (plant) {
    case "dehumidification_slope":
      return join(
        x.t("status.slope"),
        r.dehumidificationMax !== undefined && x.t("status.slope_max", { max: x.n(r.dehumidificationMax) }),
      );
    case "dehumidification_setpoint":
      return r.humiditySetpoint === undefined
        ? x.t("status.setpoint")
        : x.t("status.setpoint_value", { setpoint: x.p(r.humiditySetpoint) });
    case "free_cooling":
      return join(
        r.freeCoolingTarget
          ? x.t("status.cooling_target", { target: x.n(r.freeCoolingTarget.value, r.freeCoolingTarget.value % 1 ? 1 : 0) })
          : x.t("status.cooling_text"),
        r.rotor === 0 && x.t("status.cooling_rotor"),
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
