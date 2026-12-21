import type { EntityEntry, EntityState, Hass } from "../src/types.ts";

/** A reading of a Nordic S7 RER in Away mode. Entity ids as created with Home Assistant in Polish. */
const ENTITIES: [entity_id: string, translation_key: string, state: string, unit?: string][] = [
  ["climate.flexit_nordic", "flexit_bacnet", "fan_only"],
  ["sensor.flexit_nordic_temperatura_powietrza_czerpanego", "outside_air_temperature", "9.8", "°C"],
  ["sensor.flexit_nordic_temperatura_powietrza_nawiewanego", "supply_air_temperature", "21.5", "°C"],
  ["sensor.flexit_nordic_temperatura_powietrza_wywiewanego", "extract_air_temperature", "22.1", "°C"],
  ["sensor.flexit_nordic_temperatura_powietrza_wyrzucanego", "exhaust_air_temperature", "17.0", "°C"],
  ["sensor.flexit_nordic_temperatura_w_pomieszczeniu", "room_temperature", "0.0", "°C"],
  ["sensor.flexit_nordic_sygnal_nawiew", "supply_air_fan_control_signal", "35", "%"],
  ["sensor.flexit_nordic_wentylator_nawiewny", "supply_air_fan_rpm", "1652", "rpm"],
  ["sensor.flexit_nordic_sygnal_wywiew", "exhaust_air_fan_control_signal", "35", "%"],
  ["sensor.flexit_nordic_wentylator_wywiewny", "exhaust_air_fan_rpm", "1652", "rpm"],
  ["sensor.flexit_nordic_predkosc_wymiennika", "heat_exchanger_speed", "5", "%"],
  ["sensor.flexit_nordic_sprawnosc_wymiennika", "heat_exchanger_efficiency", "41", "%"],
  ["sensor.flexit_nordic_moc_grzejnika", "electric_heater_power", "0.0", "kW"],
  ["sensor.flexit_nordic_wilgotnosc", "extract_air_humidity", "49.0", "%"],
  ["sensor.flexit_nordic_czas_pracy_filtra", "air_filter_operating_time", "6032.0", "h"],
  ["sensor.flexit_nordic_czas_kominka", "fireplace_ventilation_remaining_duration", "12", "min"],
  ["sensor.flexit_nordic_czas_szybkiej", "rapid_ventilation_remaining_duration", "30", "min"],
  ["binary_sensor.flexit_nordic_filtr", "air_filter_polluted", "off"],
  ["switch.flexit_nordic_grzejnik", "electric_heater", "on"],
  ["switch.flexit_nordic_tryb_okapu", "cooker_hood_mode", "off"],
  ["number.flexit_nordic_nawiew_poza_domem", "away_supply_fan_setpoint", "35", "%"],
  ["number.flexit_nordic_wywiew_poza_domem", "away_extract_fan_setpoint", "35", "%"],
  ["number.flexit_nordic_nawiew_dom", "home_supply_fan_setpoint", "70", "%"],
  ["number.flexit_nordic_wywiew_dom", "home_extract_fan_setpoint", "90", "%"],
  ["number.flexit_nordic_nawiew_wysoki", "high_supply_fan_setpoint", "100", "%"],
  ["number.flexit_nordic_wywiew_wysoki", "high_extract_fan_setpoint", "100", "%"],
  ["number.flexit_nordic_nawiew_kominek", "fireplace_supply_fan_setpoint", "80", "%"],
  ["number.flexit_nordic_wywiew_kominek", "fireplace_extract_fan_setpoint", "70", "%"],
  ["number.flexit_nordic_nawiew_okap", "cooker_hood_supply_fan_setpoint", "70", "%"],
  ["number.flexit_nordic_wywiew_okap", "cooker_hood_extract_fan_setpoint", "75", "%"],
];

/** Entities that are proposed for Home Assistant, but not part of a release yet. */
const NEW_ENTITIES: typeof ENTITIES = [
  ["sensor.flexit_nordic_stan_centrali", "plant_state", "normal_operation"],
  ["sensor.flexit_nordic_wilgotnosc_zadana", "humidity_setpoint", "80.0", "%"],
  ["switch.flexit_nordic_osuszanie", "dehumidification_setpoint_control", "on"],
  ["binary_sensor.flexit_nordic_osuszanie_wzrost", "dehumidification_by_slope", "off"],
  ["binary_sensor.flexit_nordic_free_cooling", "free_cooling_active", "off"],
  ["number.flexit_nordic_osuszanie_maks", "dehumidification_max_runtime", "120", "min"],
  ["number.flexit_nordic_free_cooling_zadana", "free_cooling_extract_air_setpoint", "22.0", "°C"],
];

const PLANT_STATES: Record<string, [en: string, pl: string]> = {
  normal_operation: ["Normal operation", "Normalna praca"],
  dehumidification_slope: ["Dehumidification (rapid humidity rise)", "Osuszanie (szybki wzrost wilgotności)"],
  dehumidification_setpoint: ["Dehumidification (humidity above setpoint)", "Osuszanie (wilgotność powyżej zadanej)"],
  free_cooling: ["Free cooling", "Free cooling"],
  deicing_heat_exchanger: ["Deicing (heat exchanger)", "Odszranianie (wymiennik)"],
  air_quality_control: ["Air quality control", "Jakość powietrza"],
  alarm_protection: ["Alarm protection", "Ochrona – alarm"],
  shutdown: ["Shutdown", "Wyłączanie"],
  startup: ["Startup", "Uruchamianie"],
};

export interface FixtureOptions {
  language?: string;
  /** Only the entities that Home Assistant itself has. */
  upstreamOnly?: boolean;
  /** States by translation key; null removes the entity. */
  set?: Record<string, string | null>;
  climate?: Record<string, unknown>;
  model_id?: string;
}

export const DEVICE = "device1";

export function fixture(options: FixtureOptions = {}): Hass {
  const language = options.language ?? "pl";
  const states: Record<string, EntityState> = {};
  const entities: Record<string, EntityEntry> = {};

  for (const [entity_id, translation_key, initial, unit] of [
    ...ENTITIES,
    ...(options.upstreamOnly ? [] : NEW_ENTITIES),
  ]) {
    const state = options.set?.[translation_key] ?? initial;
    if (options.set?.[translation_key] === null) continue;
    entities[entity_id] = { entity_id, translation_key, platform: "flexit_bacnet", device_id: DEVICE };
    states[entity_id] = { entity_id, state, attributes: unit ? { unit_of_measurement: unit } : {} };
  }
  states["climate.flexit_nordic"]!.attributes = {
    preset_mode: "away",
    preset_modes: ["away", "home", "high", "fireplace"],
    current_temperature: 0,
    ...options.climate,
  };

  return {
    states,
    entities,
    devices: {
      [DEVICE]: {
        id: DEVICE,
        name: "Flexit Nordic",
        model_id: options.model_id ?? "S7 SW RER",
        serial_number: "800140-000000",
      },
    },
    locale: { language },
    formatEntityState: (state) => PLANT_STATES[state.state]?.[language === "pl" ? 1 : 0] ?? state.state,
    callService: async () => undefined,
  };
}
