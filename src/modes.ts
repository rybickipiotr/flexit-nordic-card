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
  if (r.preset === "fireplace") return "fireplace";
  // The integration reports the cooker hood mode as the high preset.
  if (r.hood) return "hood";
  return PRESETS.find((mode) => mode === r.preset);
}

export function availableModes(r: Reading): Mode[] {
  const hood: Mode[] = r.hood === undefined ? [] : ["hood"];
  return [...PRESETS.filter((mode) => r.presets.includes(mode)), ...hood, "off"];
}

/**
 * The service calls that change the mode, in order. The integration itself ends
 * the fireplace mode only when another preset is chosen, and never ends the cooker
 * hood mode, so the card has to do that first. The switch of the cooker hood can
 * be on in any mode, so it is checked separately.
 */
export function commands(r: Reading, to: Mode, map: EntityMap): ServiceCall[] {
  const from = activeMode(r);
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
  if (r.hood && to !== "hood") calls.push(hood("turn_off"));
  if (from === "fireplace" && (to === "hood" || to === "off")) calls.push(preset("home"));
  // Both are temporary modes on top of running ventilation.
  if (from === "off" && (to === "hood" || to === "fireplace")) calls.push(fans("fan_only"));

  if (to === "hood") calls.push(hood("turn_on"));
  else if (to === "off") calls.push(fans("off"));
  else calls.push(preset(to));
  return calls;
}

/** The text of an error of a service call; a lost connection has only a number. */
export function failure(error: unknown): string | undefined {
  const { message, error: nested } = (error ?? {}) as { message?: unknown; error?: { message?: unknown } };
  return [message, nested?.message].find((text): text is string => typeof text === "string" && text !== "");
}
