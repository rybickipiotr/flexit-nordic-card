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
  heater: ["sensor", "electric_heater_power"],
  heaterSwitch: ["switch", "electric_heater"],
  humidity: ["sensor", "extract_air_humidity"],
  humiditySetpoint: ["sensor", "humidity_setpoint"],
  humidityControl: ["switch", "dehumidification_setpoint_control"],
  dehumidificationMax: ["number", "dehumidification_max_runtime"],
  slope: ["binary_sensor", "dehumidification_by_slope"],
  freeCooling: ["binary_sensor", "free_cooling_active"],
  freeCoolingTarget: ["number", "free_cooling_extract_air_setpoint"],
  filterHours: ["sensor", "air_filter_operating_time"],
  filterPeriod: ["sensor", "air_filter_exchange_interval"],
  filterDirty: ["binary_sensor", "air_filter_polluted"],
  plantState: ["sensor", "plant_state"],
  hood: ["switch", "cooker_hood_mode"],
  fireplaceMinutes: ["sensor", "fireplace_ventilation_remaining_duration"],
  fireplaceSupply: ["number", "fireplace_supply_fan_setpoint"],
  fireplaceExtract: ["number", "fireplace_extract_fan_setpoint"],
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

/** The entity ids of the unit by domain and translation key; the climate entity by its domain only. */
export function deviceEntities(hass: Hass, deviceId: string): Map<string, string> {
  const found = new Map<string, string>();
  for (const { platform, device_id, entity_id, translation_key } of Object.values(hass.entities)) {
    if (platform !== PLATFORM || device_id !== deviceId) continue;
    const domain = entity_id.split(".", 1)[0]!;
    found.set(domain === "climate" ? domain : `${domain}.${translation_key ?? entity_id}`, entity_id);
  }
  return found;
}

export function findEntities(hass: Hass, deviceId: string, overrides: CardConfig["entities"] = {}): EntityMap {
  const found = deviceEntities(hass, deviceId);
  const climate = found.get("climate");
  const map: EntityMap = climate ? { climate } : {};
  for (const [key, [domain, translationKey]] of Object.entries(KEYS)) {
    const entityId = found.get(`${domain}.${translationKey}`);
    if (entityId) map[key as Key] = entityId;
  }
  return { ...map, ...overrides };
}

/** What the card picker of Home Assistant offers for an entity: this card, when it shows the entity. */
export function suggestion(hass: Hass, entityId: string): { config: CardConfig } | null {
  const entity = hass.entities[entityId];
  if (entity?.platform !== PLATFORM || !entity.device_id) return null;
  if (!Object.values(findEntities(hass, entity.device_id)).includes(entityId)) return null;
  const several = pickDevice(hass, {}).error === "several";
  return { config: { type: "custom:flexit-nordic-card", ...(several && { device_id: entity.device_id }) } };
}
