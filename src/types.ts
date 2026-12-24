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
  locale: { language: string; number_format?: string; time_format?: string; time_zone?: string };
  config?: { unit_system: { temperature: string }; time_zone?: string };
  themes?: { darkMode?: boolean };
  formatEntityState(entity: EntityState, state?: string): string;
  callWS<T>(message: { type: string } & Record<string, unknown>): Promise<T>;
  callService(domain: string, service: string, data: Record<string, unknown>): Promise<unknown>;
}

export type Side = "left" | "right";

export type Mode = "away" | "home" | "high" | "fireplace" | "hood" | "off";

export const SECTIONS = ["drawing", "status", "temperature", "modes", "indicators", "chart", "settings"] as const;
export type Section = (typeof SECTIONS)[number];

export interface CardConfig {
  type?: string;
  device_id?: string;
  orientation?: "auto" | Side;
  /** Entity ids by the card's own keys, see KEYS in entities.ts. */
  entities?: Record<string, string>;
  /** Power of the whole unit, from a meter outside the integration; nothing is shown without it. */
  power_entity?: string;
  /** The valve that chooses where the outdoor air comes from, from outside the integration; nothing is shown without it. */
  intake_entity?: string;
  /** What the card calls the valve. */
  intake_name?: string;
  /** What the card calls the states of the valve, in the order of the buttons. */
  intake_positions?: { state: string; name?: string }[];
  /** Replaces the period after which the unit wants new filters; half a year when neither tells it. */
  filter_months?: number;
  /** The filter is green while more days than this are left, 30 by default. */
  filter_warning_days?: number;
  /** The filter is red when no more days than this are left, 0 by default. */
  filter_alert_days?: number;
  /** The humidity is red below this percentage, 20 by default. */
  humidity_alert_below?: number;
  /** The humidity is yellow below this percentage, 30 by default. */
  humidity_warning_below?: number;
  /** The humidity is yellow above this percentage, 50 by default. */
  humidity_warning_above?: number;
  /** The humidity is red above this percentage, 60 by default. */
  humidity_alert_above?: number;
  /** False removes the settings of the unit together with their button, like hiding their section. */
  show_settings?: boolean;
  /** Hides everything that changes something: the modes, the settings and the buttons of the intake valve. */
  read_only?: boolean;
  hide?: Section[];
}
