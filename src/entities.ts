import type { CardConfig, DeviceEntry, Hass } from "./types.ts";

const PLATFORM = "flexit_bacnet";

/** The card's name for an entity: its domain and the integration's translation key. */
export const KEYS = {
  outside: ["sensor", "outside_air_temperature"],
  supply: ["sensor", "supply_air_temperature"],
  extract: ["sensor", "extract_air_temperature"],
  exhaust: ["sensor", "exhaust_air_temperature"],
  supplyFan: ["sensor", "supply_air_fan_control_signal"],
  supplyRpm: ["sensor", "supply_air_fan_rpm"],
  exhaustFan: ["sensor", "exhaust_air_fan_control_signal"],
  exhaustRpm: ["sensor", "exhaust_air_fan_rpm"],
  rotor: ["sensor", "heat_exchanger_speed"],
  efficiency: ["sensor", "heat_exchanger_efficiency"],
  heater: ["sensor", "electric_heater_power"],
  humidity: ["sensor", "extract_air_humidity"],
  humiditySetpoint: ["sensor", "humidity_setpoint"],
  humidityControl: ["switch", "dehumidification_setpoint_control"],
  dehumidificationMax: ["number", "dehumidification_max_runtime"],
  slope: ["binary_sensor", "dehumidification_by_slope"],
  freeCooling: ["binary_sensor", "free_cooling_active"],
  freeCoolingTarget: ["number", "free_cooling_extract_air_setpoint"],
  filterHours: ["sensor", "air_filter_operating_time"],
  filterDirty: ["binary_sensor", "air_filter_polluted"],
  plantState: ["sensor", "plant_state"],
  hood: ["switch", "cooker_hood_mode"],
  fireplaceMinutes: ["sensor", "fireplace_ventilation_remaining_duration"],
  awaySupply: ["number", "away_supply_fan_setpoint"],
  awayExtract: ["number", "away_extract_fan_setpoint"],
  homeSupply: ["number", "home_supply_fan_setpoint"],
  homeExtract: ["number", "home_extract_fan_setpoint"],
  highSupply: ["number", "high_supply_fan_setpoint"],
  highExtract: ["number", "high_extract_fan_setpoint"],
  fireplaceSupply: ["number", "fireplace_supply_fan_setpoint"],
  fireplaceExtract: ["number", "fireplace_extract_fan_setpoint"],
  hoodSupply: ["number", "cooker_hood_supply_fan_setpoint"],
  hoodExtract: ["number", "cooker_hood_extract_fan_setpoint"],
} as const satisfies Record<string, readonly [domain: string, translationKey: string]>;

export type Key = keyof typeof KEYS | "climate";
export type EntityMap = Partial<Record<Key, string>>;

export interface DeviceChoice {
  device?: DeviceEntry;
  error?: "none" | "several" | "missing";
}

export function pickDevice(hass: Hass, config: Pick<CardConfig, "device_id">): DeviceChoice {
  if (config.device_id) {
    const device = hass.devices[config.device_id];
    return device ? { device } : { error: "missing" };
  }
  const ids = new Set<string>();
  for (const entity of Object.values(hass.entities)) {
    if (entity.platform === PLATFORM && entity.device_id) ids.add(entity.device_id);
  }
  const devices = [...ids].flatMap((id) => hass.devices[id] ?? []);
  if (devices.length > 1) return { error: "several" };
  return devices[0] ? { device: devices[0] } : { error: "none" };
}

export function findEntities(hass: Hass, deviceId: string, overrides: CardConfig["entities"] = {}): EntityMap {
  const found = new Map<string, string>();
  let climate: string | undefined;
  for (const entity of Object.values(hass.entities)) {
    if (entity.platform !== PLATFORM || entity.device_id !== deviceId) continue;
    const domain = entity.entity_id.split(".", 1)[0];
    if (domain === "climate") climate = entity.entity_id;
    else found.set(`${domain}.${entity.translation_key}`, entity.entity_id);
  }

  const map: EntityMap = climate ? { climate } : {};
  for (const [key, [domain, translationKey]] of Object.entries(KEYS)) {
    const entityId = found.get(`${domain}.${translationKey}`);
    if (entityId) map[key as Key] = entityId;
  }
  return { ...map, ...overrides };
}
