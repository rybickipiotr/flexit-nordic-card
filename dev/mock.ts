/** Preview of the card without Home Assistant: every situation, model, language and width. */
import "../src/card.ts";
import type { Raw } from "../src/history.ts";
import type { CardConfig, Hass } from "../src/types.ts";
import { fixture, type FixtureOptions } from "../test/fixture.ts";

customElements.define(
  "ha-card",
  class extends HTMLElement {
    connectedCallback() {
      this.style.cssText =
        "display:block;box-sizing:border-box;background:var(--card-background-color);color:var(--primary-text-color);" +
        "border:1px solid var(--divider-color);border-radius:12px;font-size:14px;line-height:20px";
    }
  },
);

const air = (outside: number, supply: number, extract: number, exhaust: number) => ({
  outside_air_temperature: String(outside),
  supply_air_temperature: String(supply),
  extract_air_temperature: String(extract),
  exhaust_air_temperature: String(exhaust),
});
const fans = (supply: number, exhaust: number) => ({
  supply_air_fan_control_signal: String(supply),
  supply_air_fan_rpm: String(supply && supply * 37 + 357),
  exhaust_air_fan_control_signal: String(exhaust),
  exhaust_air_fan_rpm: String(exhaust && exhaust * 37 + 357),
});

const OFFLINE = Object.fromEntries(
  Object.values(fixture().entities).map((entity) => [entity.translation_key!, "unavailable"]),
);

export const SCENES: Record<string, FixtureOptions> = {
  now: {},
  shower: {
    climate: { preset_mode: "home" },
    set: { ...air(4.2, 19.6, 22.4, 7.9), ...fans(100, 100), plant_state: "dehumidification_slope", heat_exchanger_speed: "90",
      extract_air_humidity: "78", humidity_setpoint: "70" },
  },
  cooling: {
    climate: { preset_mode: "home" },
    set: { ...air(18.4, 19, 24.6, 23.9), ...fans(100, 100), plant_state: "free_cooling", heat_exchanger_speed: "0",
      humidity_setpoint: "70" },
  },
  deicing: {
    climate: { preset_mode: "home" },
    set: { ...air(-14, 16.8, 21.6, -3.5), ...fans(40, 90), plant_state: "deicing_heat_exchanger", heat_exchanger_speed: "40",
      electric_heater_power: "0.6", extract_air_humidity: "34" },
  },
  fireplace: {
    climate: { preset_mode: "fireplace" },
    set: { ...air(1.5, 20.2, 22, 5.6), ...fans(80, 70), heat_exchanger_speed: "85" },
  },
  off: {
    set: { ...fans(0, 0), flexit_bacnet: "off", plant_state: "shutdown", heat_exchanger_speed: "0" },
  },
  alarm: {
    set: { plant_state: "alarm_protection", air_filter_polluted: "on", air_filter_operating_time: "9100",
      electric_heater_power: "1.25" },
  },
  heater_off: { set: { electric_heater: "off" } },
  no_heater: { set: { electric_heater: null, electric_heater_power: null } },
  offline: { set: OFFLINE },
  upstream: { upstreamOnly: true },
};

const MINUTE = 60_000;

/** A day in which it froze at night, somebody had a shower and the unit cooled the house for a while. */
function history(hass: Hass, end: number, { cold = true, stopped = false }): Record<string, Raw> {
  const wave = (minute: number, hours: number, shift = 0) => Math.sin(((minute / 60 - shift) / hours) * 2 * Math.PI);
  const value: Record<string, (minute: number) => number> = {
    outside_air_temperature: (m) => 4 + 7 * wave(m, 24, 15) + 0.3 * wave(m, 0.7),
    supply_air_temperature: (m) => 20.5 + wave(m, 24, 15) + 0.4 * wave(m, 1.3),
    extract_air_temperature: (m) => 22.4 + 0.5 * wave(m, 12) + (m > 900 && m < 960 ? 1.2 : 0),
    exhaust_air_temperature: (m) => 13 + 5 * wave(m, 24, 15) + 0.6 * wave(m, 1.9),
    // It rises fast in the shower and goes down slowly after it.
    extract_air_humidity: (m) => 45 + 3 * wave(m, 24, 3) + 0.5 * wave(m, 1.7) + (m < 900 ? 0 : 32 * Math.min(1, (m - 900) / 25) * Math.exp(-Math.max(0, m - 930) / 70)),
    heat_exchanger_speed: (m) => (stopped && m >= 600 && m < 700) || (m >= 1130 && m < 1330) ? 0 : Math.round(40 - 32 * wave(m, 24, 15) + 5 * wave(m, 1.1)),
  };
  const states: [minute: number, state: string][] = [[0, "normal_operation"], [330, "deicing_heat_exchanger"], [345, "normal_operation"],
    [900, "dehumidification_slope"], [990, "normal_operation"], [1130, "free_cooling"], [1330, "normal_operation"]];
  const heater: typeof states = [[0, "0.0"], ...(cold ? [[320, "0.4"], [330, "1.25"], [350, "0.9"], [365, "0.5"], [380, "0.2"], [390, "0.0"]] as typeof states : [])];
  // As an S7 does it: a shutdown for a minute, and then normal operation although nothing works.
  if (stopped) states.splice(3, 0, [600, "shutdown"], [601, "normal_operation"], [700, "startup"], [702, "normal_operation"]);
  const climate: typeof states = [[0, "fan_only"], ...(stopped ? [[600, "off"], [700, "fan_only"]] as typeof states : [])];
  /** Away at night and in the end, Home in between, and at the top for the shower and the cooling. */
  const fan = (home: number, deicing: number): typeof states => [[0, home], [120, 35], [330, deicing], [345, 35], [540, home],
    ...(stopped ? [[600, 0], [700, home]] : []), [900, 100], [990, home], [1130, 100], [1330, 35]].map(([minute, speed]) => [minute!, String(speed)]);
  const at = (minute: number) => (end - (1440 - minute) * MINUTE) / 1000;
  return Object.fromEntries(Object.values(hass.entities).flatMap(({ entity_id, translation_key }): [string, Raw][] => {
    const changes = {
      flexit_bacnet: climate, plant_state: states, electric_heater_power: heater,
      supply_air_fan_control_signal: fan(70, 40), exhaust_air_fan_control_signal: fan(90, 90),
    }[translation_key!];
    if (changes) return [[entity_id, changes.map(([minute, s]) => ({ s, lu: at(minute) }))]];
    const read = value[translation_key!];
    return read ? [[entity_id, Array.from({ length: 720 }, (_, i) => ({ s: read(i * 2).toFixed(1), lu: at(i * 2) }))]] : [];
  }));
}

export interface Show extends CardConfig {
  scene?: string;
  model?: string;
  language?: string;
  theme?: string;
  width?: number;
}

const calls: string[] = [];
/** When the card asked for the history, and what it asked. */
const asked: Record<string, unknown>[] = [];
const api = {
  calls,
  asked,
  /** What Home Assistant answers: a day, one without heating, one with a stop, nothing at all or an error. */
  history: "day" as "day" | "warm" | "stopped" | "nothing" | "error",
  scenes: Object.keys(SCENES),
  /** Makes the n-th service call fail. */
  failAt: 0,
  hass: undefined as Hass | undefined,
  /** Home Assistant reports something new. */
  async update(options: FixtureOptions, others: Record<string, string> = {}) {
    const card = document.querySelector("flexit-nordic-card") as HTMLElement & { hass: Hass; updateComplete: Promise<unknown> };
    const hass = fixture(options);
    for (const [entity_id, state] of Object.entries(others)) hass.states[entity_id] = { entity_id, state, attributes: {} };
    card.hass = { ...hass, callService: card.hass.callService, callWS: card.hass.callWS };
    await card.updateComplete;
  },
  async show({ scene = "now", model = "S7 SW RER", language = "pl", theme = "dark", width = 1200, ...config }: Show = {}) {
    calls.length = asked.length = 0;
    document.body.className = theme;
    const main = document.querySelector("main")!;
    main.style.width = `${width}px`;
    const hass = fixture({ ...SCENES[scene], model_id: model, language });
    hass.states["sensor.plug"] = {
      entity_id: "sensor.plug", state: "43.1", attributes: { unit_of_measurement: "W" },
    };
    hass.states["switch.damper"] = { entity_id: "switch.damper", state: "on", attributes: {} };
    hass.callService = async (domain, service, data) => {
      calls.push([domain, service, data.preset_mode ?? data.hvac_mode ?? data.temperature ?? data.value ?? data.option ?? ""].join(" ").trim());
      if (calls.length === api.failAt) throw new Error("no answer");
    };
    hass.themes = { darkMode: theme === "dark" };
    hass.callWS = async <T,>(message: Record<string, unknown>) => {
      asked.push(message);
      if (api.history === "error") throw { code: "unknown_command", message: "Unknown command." };
      // Like Home Assistant, the first values are from exactly the time that was asked for.
      return (api.history === "nothing" ? {} : history(hass, Date.parse(message.end_time as string), { cold: api.history !== "warm", stopped: api.history === "stopped" })) as T;
    };
    api.hass = hass;
    const card = document.createElement("flexit-nordic-card") as HTMLElement & {
      hass: Hass; setConfig(config: CardConfig): void; updateComplete: Promise<unknown>;
    };
    card.setConfig({ power_entity: "sensor.plug", ...config });
    card.hass = hass;
    main.replaceChildren(card);
    await card.updateComplete;
    return card;
  },
};
Object.assign(window, { preview: api });

const options = {
  scene: api.scenes,
  model: ["S7 SW RER", "S7 SW REL", "KS3 RER", "KS3 REL", "WH4", "CL4 RER", "CL4 REL", "L6 SW", "899999"],
  language: ["pl", "en"],
  theme: ["dark", "light"],
  width: ["1200", "420", "320"],
};
const form = document.querySelector("form")!;
form.innerHTML = Object.entries(options)
  .map(([name, values]) => `<select name="${name}">${values.map((value) => `<option>${value}</option>`).join("")}</select>`)
  .join("");
const update = () => {
  const { width, ...rest } = Object.fromEntries(new FormData(form)) as Record<string, string>;
  void api.show({ ...rest, width: Number(width) });
};
form.addEventListener("change", update);
update();
