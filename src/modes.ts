import type { EntityMap } from "./entities.ts";
import type { Reading } from "./reading.ts";
import type { Mode } from "./types.ts";

export interface ServiceCall {
  domain: string;
  service: string;
  data: Record<string, unknown>;
}

const PRESETS: Mode[] = ["away", "home", "high", "fireplace"];

export function activeMode(r: Reading): Mode | undefined {
  if (r.off) return "off";
  // The integration reports the cooker hood mode as the high preset.
  if (r.hood) return "hood";
  return PRESETS.find((mode) => mode === r.preset);
}

export function availableModes(r: Reading, map: EntityMap): Mode[] {
  return [...PRESETS.filter((mode) => r.presets.includes(mode)), ...(map.hood ? (["hood"] as const) : []), "off"];
}

/**
 * The service calls that change the mode, in order. The integration itself ends
 * the fireplace mode only when another preset is chosen, and never ends the cooker
 * hood mode, so the card has to do that first.
 */
export function commands(from: Mode | undefined, to: Mode, map: EntityMap): ServiceCall[] {
  // Choosing the fireplace preset again would switch it off.
  if (from === to) return [];

  const preset = (preset_mode: Mode): ServiceCall => ({
    domain: "climate",
    service: "set_preset_mode",
    data: { entity_id: map.climate, preset_mode },
  });
  const fans = (hvac_mode: "off" | "fan_only"): ServiceCall => ({
    domain: "climate",
    service: "set_hvac_mode",
    data: { entity_id: map.climate, hvac_mode },
  });
  const hood = (service: "turn_on" | "turn_off"): ServiceCall => ({
    domain: "switch",
    service,
    data: { entity_id: map.hood },
  });

  const calls: ServiceCall[] = [];
  if (from === "hood") calls.push(hood("turn_off"));
  if (from === "fireplace" && (to === "hood" || to === "off")) calls.push(preset("home"));
  // Both are temporary modes on top of running ventilation.
  if (from === "off" && (to === "hood" || to === "fireplace")) calls.push(fans("fan_only"));

  if (to === "hood") calls.push(hood("turn_on"));
  else if (to === "off") calls.push(fans("off"));
  else calls.push(preset(to));
  return calls;
}
