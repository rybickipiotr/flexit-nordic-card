import type { DeviceEntry, Side } from "./types.ts";

/** One family per cabinet layout; every family has its own drawing. */
export type Family = "upright" | "ceiling" | "kitchen" | "attic" | "heatpump" | "neutral";

export interface Unit {
  family: Family;
  side: Side;
  /** False when the unit can be mounted either way, so only the user knows. */
  sideKnown: boolean;
  /** Model name as shown to the user, or the serial number prefix of an unknown model. */
  model: string;
}

/**
 * The first six digits of the serial number identify the model. The integration
 * does this lookup itself, but older releases of Home Assistant do not know every
 * model. Same names as in the flexit_bacnet library, version 2.3.2.
 */
const MODELS: Record<string, string> = {
  800110: "S2 RER",
  800111: "S2 REL",
  800120: "S3 RER",
  800121: "S3 REL",
  800130: "S4 RER",
  800131: "S4 REL",
  800140: "S7 SW RER",
  800141: "S7 SW REL",
  800150: "L6 SW",
  800200: "CL3 RER",
  800201: "CL3 REL",
  800210: "CL2 RER",
  800211: "CL2 REL",
  800220: "CL4 RER",
  800221: "CL4 REL",
  800300: "KS3 RER",
  800301: "KS3 REL",
  800481: "WH4",
  800501: "WH4",
  800502: "W4",
  800505: "WH4 XL",
};

const FAMILIES: [RegExp, Family][] = [
  [/^S\d/, "upright"],
  [/^CL\d/, "ceiling"],
  [/^KS\d/, "kitchen"],
  [/^L\d/, "attic"],
  [/^WH?\d/, "heatpump"],
];

export function resolveUnit(
  device: Pick<DeviceEntry, "model_id" | "serial_number">,
  orientation: "auto" | Side = "auto",
): Unit {
  const prefix = /^\d{6}/.exec(device.serial_number ?? "")?.[0] ?? "";
  const model = device.model_id || MODELS[prefix] || prefix;
  const family = FAMILIES.find(([pattern]) => pattern.test(model))?.[1] ?? "neutral";

  // The editor leaves an empty text when the choice is cleared.
  if (orientation && orientation !== "auto") return { family, side: orientation, sideKnown: true, model };
  // REL and RER: rotor, electric heater, left or right.
  const side = /\bREL\b/.test(model) ? "left" : "right";
  return { family, side, sideKnown: family !== "attic", model };
}
