import type { EntityMap, Key } from "./entities.ts";
import type { CardConfig, Hass, Mode } from "./types.ts";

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
  efficiency?: number;
  heaterW?: number;
  humidity?: number;
  humiditySetpoint?: number;
  dehumidificationMax?: number;
  slope: boolean;
  freeCooling: boolean;
  freeCoolingTarget?: Temperature;
  filterHours?: number;
  filterDirty: boolean;
  plantState?: string;
  plantText?: string;
  fireplaceMinutes?: number;
  setpoints: Partial<Record<Mode, FanSetpoints>>;
  powerW?: number;
}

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

  return {
    online: climate !== undefined,
    off: climate?.state === "off",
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
    efficiency: number(map.efficiency),
    heaterW: watts(map.heater),
    humidity: number(map.humidity),
    humiditySetpoint: isOn("humidityControl") ? number(map.humiditySetpoint) : undefined,
    dehumidificationMax: number(map.dehumidificationMax),
    slope: isOn("slope"),
    freeCooling: isOn("freeCooling"),
    freeCoolingTarget: temperature("freeCoolingTarget"),
    filterHours: number(map.filterHours),
    filterDirty: isOn("filterDirty"),
    plantState: plant?.state,
    plantText: plant && hass.formatEntityState(plant),
    // The unit reports the full time in every other mode.
    fireplaceMinutes: preset === "fireplace" ? number(map.fireplaceMinutes) : undefined,
    setpoints: {
      away: { supply: number(map.awaySupply), extract: number(map.awayExtract) },
      home: { supply: number(map.homeSupply), extract: number(map.homeExtract) },
      high: { supply: number(map.highSupply), extract: number(map.highExtract) },
      fireplace: { supply: number(map.fireplaceSupply), extract: number(map.fireplaceExtract) },
      hood: { supply: number(map.hoodSupply), extract: number(map.hoodExtract) },
    },
    powerW: watts(config.power_entity),
  };
}
