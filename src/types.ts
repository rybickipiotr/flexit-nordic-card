/** The parts of Home Assistant's frontend API that the card uses. */

export interface EntityState {
  entity_id: string;
  state: string;
  attributes: Record<string, unknown>;
}

export interface EntityEntry {
  entity_id: string;
  platform?: string;
  translation_key?: string;
  device_id?: string;
}

export interface DeviceEntry {
  id: string;
  name?: string | null;
  name_by_user?: string | null;
  model_id?: string | null;
  serial_number?: string | null;
}

export interface Hass {
  states: Record<string, EntityState | undefined>;
  entities: Record<string, EntityEntry>;
  devices: Record<string, DeviceEntry>;
  locale: { language: string; number_format?: string };
  formatEntityState(state: EntityState): string;
  callService(domain: string, service: string, data: Record<string, unknown>): Promise<unknown>;
}

export type Side = "left" | "right";

export type Mode = "away" | "home" | "high" | "fireplace" | "hood" | "off";

export type Section = "drawing" | "status" | "modes" | "indicators";

export interface CardConfig {
  type?: string;
  device_id?: string;
  orientation?: "auto" | Side;
  /** Entity ids by the card's own keys, see KEYS in entities.ts. */
  entities?: Record<string, string>;
  power_entity?: string;
  filter_months?: number;
  read_only?: boolean;
  hide?: Section[];
}
