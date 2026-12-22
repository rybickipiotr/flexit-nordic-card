import { deviceEntities } from "./entities.ts";
import type { TextKey, Texts } from "./localize.ts";
import type { ServiceCall } from "./modes.ts";
import type { Reading } from "./reading.ts";
import type { EntityState, Hass } from "./types.ts";

export type Value = number | boolean | string;

export interface NumberControl {
  kind: "number";
  value: number;
  min: number;
  max: number;
  step: number;
  decimals: number;
  unit: string;
}
export interface SwitchControl {
  kind: "switch";
  value: boolean;
}
export interface SelectControl {
  kind: "select";
  value: string;
  options: [value: string, text: string][];
}

export interface Setting {
  id: string;
  entity: string;
  /** Short, because the group is named above it. */
  name: string;
  /** Clear also without the group. */
  label: string;
  control: NumberControl | SwitchControl | SelectControl;
}

export interface FanRow {
  name: string;
  supply?: Setting;
  extract?: Setting;
}

export interface Group {
  name: string;
  settings: Setting[];
  /** The same settings as a table. */
  rows?: FanRow[];
}

const FANS: [mode: TextKey, key: string][] = [
  ["mode.away", "away"],
  ["mode.home", "home"],
  ["mode.high", "high"],
  ["mode.fireplace", "fireplace"],
  ["mode.hood", "cooker_hood"],
];

/** The settings that the card has a short name for, by domain and translation key. */
const GROUPS: [name: TextKey, settings: Record<string, TextKey>][] = [
  ["settings.fireplace", { "number.fireplace_mode_runtime": "setting.fireplace_time" }],
  ["settings.humidity", {
    "switch.dehumidification_setpoint_control": "setting.humidity_control",
    "number.humidity_setpoint_home": "setting.humidity_home",
    "number.humidity_setpoint_away": "setting.humidity_away",
    "number.humidity_setpoint_high": "setting.humidity_high",
    "number.dehumidification_switch_off_delay": "setting.off_delay",
    "number.dehumidification_max_runtime": "setting.max_time",
  }],
  ["settings.slope", {
    "select.dehumidification_slope_control": "setting.slope_control",
    "number.dehumidification_slope_switch_on": "setting.slope_on",
    "number.dehumidification_slope_switch_off": "setting.slope_off",
    "number.dehumidification_slope_on_delay": "setting.on_delay",
  }],
  ["settings.cooling", {
    "switch.free_cooling": "setting.cooling_enabled",
    "number.free_cooling_extract_air_setpoint": "setting.cooling_extract",
    "number.free_cooling_outside_air_limit": "setting.cooling_outside",
    "number.free_cooling_start_difference": "setting.cooling_start",
    "number.free_cooling_stop_difference": "setting.cooling_stop",
  }],
  ["settings.heater", { "switch.electric_heater": "setting.heater_enabled" }],
];

/** The mode buttons already control these. */
const MODES = ["switch.cooker_hood_mode"];

/** Everything that can be set on this unit; what it does not have or report is left out. */
export function settings(hass: Hass, deviceId: string, r: Reading, x: Texts): Group[] {
  const left = deviceEntities(hass, deviceId);
  const take = (key: string): EntityState | undefined => {
    const state = hass.states[left.get(key) ?? ""];
    left.delete(key);
    return state;
  };
  const list: Group[] = [];
  const add = (group: Group) => {
    if (group.settings.length) list.push(group);
  };

  const temperature = climateSetting(hass, take("climate"), r, x);
  add({ name: x.t("settings.temperature"), settings: temperature ? [temperature] : [] });

  const fans = x.t("settings.fans");
  const rows = FANS.map(([mode, key]): FanRow => {
    const name = x.t(mode);
    const fan = (direction: "supply" | "extract") =>
      setting(hass, take(`number.${key}_${direction}_fan_setpoint`), fans, `${name}, ${x.t(`air.${direction}`)}`);
    return { name, supply: fan("supply"), extract: fan("extract") };
  }).filter((row) => row.supply || row.extract);
  add({ name: fans, settings: rows.flatMap((row) => [row.supply, row.extract]).filter((item) => item !== undefined), rows });

  for (const [name, known] of GROUPS) {
    const group = x.t(name);
    add({
      name: group,
      settings: Object.entries(known).flatMap(([key, text]) => setting(hass, take(key), group, x.t(text)) ?? []),
    });
  }

  // Other models and later releases of the integration can have more.
  for (const key of MODES) left.delete(key);
  const other = x.t("settings.other");
  const device = hass.devices[deviceId];
  add({
    name: other,
    settings: [...left.values()].flatMap((entityId) => {
      const state = hass.states[entityId];
      return setting(hass, state, other, shortName(state, device?.name_by_user || device?.name)) ?? [];
    }),
  });
  return list;
}

function setting(hass: Hass, state: EntityState | undefined, group: string, name: string): Setting | undefined {
  const control = state && controlOf(hass, state);
  return control && { id: state.entity_id, entity: state.entity_id, name, label: `${group}: ${name}`, control };
}

function controlOf(hass: Hass, state: EntityState): Setting["control"] | undefined {
  if (["unavailable", "unknown"].includes(state.state)) return undefined;
  const { min, max, step, options, unit_of_measurement: unit } = state.attributes;
  switch (state.entity_id.split(".", 1)[0]) {
    case "number":
      return numberControl(Number(state.state), min, max, step, unit);
    case "switch":
      return { kind: "switch", value: state.state === "on" };
    case "select":
      return {
        kind: "select",
        value: state.state,
        options: (options as string[]).map((option) => [option, hass.formatEntityState(state, option)]),
      };
    default:
      return undefined;
  }
}

function numberControl(value: number, min: unknown, max: unknown, step: unknown, unit: unknown): NumberControl | undefined {
  if (![value, min, max, step].every(Number.isFinite)) return undefined;
  const decimals = String(step).split(".")[1]?.length ?? 0;
  return { kind: "number", value, min: min as number, max: max as number, step: step as number, decimals, unit: String(unit ?? "") };
}

/**
 * The integration changes the temperature of the mode Away or Home, whichever is behind the present
 * one. That is certain only in these two modes, so only then the setting names it.
 */
function climateSetting(hass: Hass, state: EntityState | undefined, r: Reading, x: Texts): Setting | undefined {
  if (!state || !r.online) return undefined;
  const { temperature, min_temp, max_temp, target_temp_step, temperature_unit } = state.attributes;
  const unit = temperature_unit ?? hass.config?.unit_system.temperature;
  const control =
    typeof temperature === "number" ? numberControl(temperature, min_temp, max_temp, target_temp_step ?? 0.5, unit) : undefined;
  if (!control) return undefined;
  const mode = !r.hood && !r.off && (r.preset === "away" || r.preset === "home") ? r.preset : undefined;
  const name = mode ? x.t("setting.temperature_mode", { mode: x.t(`mode.${mode}`) }) : x.t("setting.temperature");
  return {
    id: `${state.entity_id} ${r.preset}`,
    entity: state.entity_id,
    name,
    label: `${x.t("settings.temperature")}: ${name}`,
    control,
  };
}

function shortName(state: EntityState | undefined, device: string | null | undefined): string {
  const name = String(state?.attributes.friendly_name ?? state?.entity_id ?? "");
  return device && name.startsWith(`${device} `) ? name.slice(device.length + 1) : name;
}

/** The nearest value that the entity accepts. */
export function fit({ min, max, step, decimals }: NumberControl, value: number): number {
  const steps = Math.round((Math.min(max, Math.max(min, value)) - min) / step);
  return Number(Math.min(max, min + steps * step).toFixed(decimals));
}

/** Units round some of the values, so a number only has to be closer than half a step. */
export function same({ control }: Setting, value: Value): boolean {
  if (control.kind === "number") return Math.abs(control.value - (value as number)) < control.step / 2;
  return control.value === value;
}

export function saveCall({ entity, control }: Setting, value: Value): ServiceCall {
  const domain = entity.split(".", 1)[0]!;
  const call = (service: string, data: object = {}): ServiceCall => ({ domain, service, data: { entity_id: entity, ...data } });
  if (control.kind === "switch") return call(value ? "turn_on" : "turn_off");
  if (control.kind === "select") return call("select_option", { option: value });
  return domain === "climate" ? call("set_temperature", { temperature: value }) : call("set_value", { value });
}
