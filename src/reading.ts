import type { EntityMap, Key } from "./entities.ts";
import type { CardConfig, Hass } from "./types.ts";

export interface Temperature {
  /** In Celsius, for colours and thresholds. */
  c: number;
  /** In the unit that Home Assistant shows. */
  value: number;
}

export interface Fan {
  percent?: number;
  rpm?: number;
}

export interface FanSetpoints {
  supply?: number;
  extract?: number;
}

/** Everything the card shows. An absent value means that the unit does not report it. */
export interface Reading {
  online: boolean;
  off: boolean;
  /** Unknown when the switch is missing or does not answer. */
  hood?: boolean;
  preset?: string;
  presets: string[];
  temps: Partial<Record<"outside" | "supply" | "extract" | "exhaust", Temperature>>;
  supplyFan: Fan;
  exhaustFan: Fan;
  /** Both fans stand, so the sensors measure still air in the ducts. */
  still: boolean;
  rotor?: number;
  heaterW?: number;
  /** Ready may heat but does not at the moment; idle does not heat and there is no more to know. */
  heater?: "off" | "idle" | "ready" | "heating";
  humidity?: number;
  humiditySetpoint?: number;
  dehumidificationMax?: number;
  slope: boolean;
  freeCooling: boolean;
  freeCoolingTarget?: Temperature;
  filterHours?: number;
  /** In hours, as set in the unit. */
  filterPeriod?: number;
  filterDirty: boolean;
  plantState?: string;
  plantText?: string;
  fireplaceMinutes?: number;
  fireplaceFans: FanSetpoints;
  powerW?: number;
}

/** Home Assistant lets the user choose the unit of a duration. */
const HOURS: Record<string, number> = { s: 1 / 3600, min: 1 / 60, h: 1, d: 24, w: 168 };

export function read(hass: Hass, map: EntityMap, config: Pick<CardConfig, "power_entity">): Reading {
  const state = (entityId: string | undefined) => {
    const found = entityId ? hass.states[entityId] : undefined;
    return found && found.state !== "unavailable" && found.state !== "unknown" ? found : undefined;
  };
  const number = (entityId: string | undefined) => {
    const value = Number.parseFloat(state(entityId)?.state ?? "");
    return Number.isFinite(value) ? value : undefined;
  };
  const unit = (entityId: string | undefined) => state(entityId)?.attributes.unit_of_measurement;
  const hours = (entityId: string | undefined) => {
    const value = number(entityId);
    return value === undefined ? undefined : value * (HOURS[String(unit(entityId))] ?? 1);
  };
  const isOn = (key: Key) => state(map[key])?.state === "on";

  const temperature = (key: Key): Temperature | undefined => {
    const value = number(map[key]);
    if (value === undefined) return undefined;
    return { value, c: unit(map[key]) === "°F" ? ((value - 32) * 5) / 9 : value };
  };
  const watts = (entityId: string | undefined) => {
    const value = number(entityId);
    if (value === undefined) return undefined;
    // Rounded, because 0.0431 kW is not exactly 43.1 W in binary.
    return unit(entityId) === "kW" ? Math.round(value * 1e6) / 1e3 : value;
  };

  const climate = state(map.climate);
  const preset = climate?.attributes.preset_mode as string | undefined;
  const supplyFan = { percent: number(map.supplyFan), rpm: number(map.supplyRpm) };
  const exhaustFan = { percent: number(map.exhaustFan), rpm: number(map.exhaustRpm) };
  const plant = state(map.plantState);
  const off = climate?.state === "off";
  const heaterW = watts(map.heater);
  const heater = (): Reading["heater"] => {
    if (heaterW === undefined) return undefined;
    if (heaterW > 0) return "heating";
    const enabled = state(map.heaterSwitch)?.state;
    if (enabled === "off") return "off";
    return enabled === "on" && !off ? "ready" : "idle";
  };

  return {
    online: climate !== undefined,
    off,
    hood: ["on", "off"].includes(state(map.hood)?.state ?? "") ? isOn("hood") : undefined,
    preset,
    presets: (climate?.attributes.preset_modes as string[] | undefined) ?? [],
    temps: {
      outside: temperature("outside"),
      supply: temperature("supply"),
      extract: temperature("extract"),
      exhaust: temperature("exhaust"),
    },
    supplyFan,
    exhaustFan,
    still: supplyFan.percent === 0 && exhaustFan.percent === 0,
    rotor: number(map.rotor),
    heaterW,
    heater: heater(),
    humidity: number(map.humidity),
    humiditySetpoint: isOn("humidityControl") ? number(map.humiditySetpoint) : undefined,
    dehumidificationMax: number(map.dehumidificationMax),
    slope: isOn("slope"),
    freeCooling: isOn("freeCooling"),
    freeCoolingTarget: temperature("freeCoolingTarget"),
    filterHours: number(map.filterHours),
    filterPeriod: hours(map.filterPeriod),
    filterDirty: isOn("filterDirty"),
    plantState: plant?.state,
    plantText: plant && hass.formatEntityState(plant),
    // The unit reports the full time in every other mode.
    fireplaceMinutes: preset === "fireplace" ? number(map.fireplaceMinutes) : undefined,
    fireplaceFans: { supply: number(map.fireplaceSupply), extract: number(map.fireplaceExtract) },
    powerW: watts(config.power_entity),
  };
}
