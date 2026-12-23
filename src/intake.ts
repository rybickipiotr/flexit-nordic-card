import type { Texts } from "./localize.ts";
import type { ServiceCall } from "./modes.ts";
import type { CardConfig, Hass } from "./types.ts";

export interface Position {
  state: string;
  name: string;
  active: boolean;
  call: ServiceCall;
}

export interface Intake {
  entity: string;
  name: string;
  /** The present position, also one that cannot be chosen. */
  value: string;
  /** Empty when the entity only tells the position. */
  positions: Position[];
  /** False while the entity does not answer. */
  ready: boolean;
}

/** The kinds of entities that can move a valve, with the service for each of their states. */
const SERVICES: Record<string, Record<string, string>> = {
  switch: { on: "turn_on", off: "turn_off" },
  input_boolean: { on: "turn_on", off: "turn_off" },
  cover: { open: "open_cover", closed: "close_cover" },
  valve: { open: "open_valve", closed: "close_valve" },
};
const LISTS = ["select", "input_select"];
export const INTAKE_DOMAINS = [...Object.keys(SERVICES), ...LISTS, "binary_sensor", "sensor"];

/** Unquoted on and off are true and false in the YAML of Home Assistant. */
const text = (state: unknown): string => (state === true ? "on" : state === false ? "off" : String(state ?? ""));

/** The valve that chooses where the outdoor air comes from. It is not a part of the unit, so the user names everything. */
export function intake(hass: Hass, config: CardConfig, x: Texts): Intake | undefined {
  const entity = config.intake_entity;
  if (!entity) return undefined;
  const found = hass.states[entity];
  const ready = found !== undefined && found.state !== "unavailable" && found.state !== "unknown";
  const given = (config.intake_positions ?? []).filter((item) => item && text(item.state));
  const name = (state: string) =>
    given.find((item) => text(item.state) === state)?.name || (found ? hass.formatEntityState(found, state) : state);

  const domain = entity.split(".", 1)[0]!;
  const list = LISTS.includes(domain);
  const states = list ? ((found?.attributes.options as string[] | undefined) ?? given.map((item) => text(item.state))) : Object.keys(SERVICES[domain] ?? {});
  const chosen = given.length ? given.map((item) => text(item.state)).filter((state) => states.includes(state)) : states;
  return {
    entity,
    name: config.intake_name || x.t("intake.name"),
    value: found ? name(found.state) : "–",
    ready,
    positions: chosen.map((state) => ({
      state,
      name: name(state),
      active: ready && found.state === state,
      call: list
        ? { domain, service: "select_option", data: { entity_id: entity, option: state } }
        : { domain, service: SERVICES[domain]![state]!, data: { entity_id: entity } },
    })),
  };
}
