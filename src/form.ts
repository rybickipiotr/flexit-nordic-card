import { filterLimits, humidityLimits } from "./indicators.ts";
import { INTAKE_DOMAINS } from "./intake.ts";
import { texts, type TextKey } from "./localize.ts";
import { SECTIONS } from "./types.ts";

/** A field of the editor that is built into Home Assistant. */
export interface Field {
  name: string;
  type?: "expandable" | "grid";
  title?: string;
  flatten?: boolean;
  selector?: Record<string, unknown>;
  schema?: Field[];
}

const number = (name: string, max: number, unit: string): Field => ({
  name,
  selector: { number: { min: 0, max, mode: "box", unit_of_measurement: unit } },
});

/** The editor of the card. The ids of single entities can be given only in YAML. */
export function form(language: string) {
  const x = texts(language);
  const options = (values: readonly string[], section: string) =>
    values.map((value) => ({ value, label: x.t(`${section}.${value}` as TextKey) }));
  const { warning, alert } = filterLimits({});
  const [alertBelow, warningBelow, warningAbove, alertAbove] = humidityLimits({});
  /** What an empty field means. */
  const hints: Record<string, string> = {
    device_id: x.t("hint.device_id"),
    orientation: x.t("hint.orientation"),
    power_entity: x.t("hint.power_entity"),
    intake_entity: x.t("hint.intake_entity"),
    intake_name: x.t("hint.default", { value: x.t("intake.name") }),
    intake_positions: x.t("hint.intake_positions"),
    filter_months: x.t("hint.filter_months"),
    ...Object.fromEntries(Object.entries({
      filter_warning_days: warning,
      filter_alert_days: alert,
      humidity_alert_below: alertBelow,
      humidity_warning_below: warningBelow,
      humidity_warning_above: warningAbove,
      humidity_alert_above: alertAbove,
    }).map(([name, value]) => [name, x.t("hint.default", { value })])),
  };

  const schema: Field[] = [
    { name: "device_id", selector: { device: { integration: "flexit_bacnet" } } },
    { name: "orientation", selector: { select: { mode: "dropdown", options: options(["auto", "left", "right"], "side") } } },
    { name: "power_entity", selector: { entity: { filter: { domain: "sensor", device_class: "power" } } } },
    { name: "hide", selector: { select: { multiple: true, mode: "list", options: options(SECTIONS, "section") } } },
    { name: "read_only", selector: { boolean: {} } },
    {
      name: "intake",
      type: "expandable",
      flatten: true,
      title: x.t("intake.name"),
      schema: [
        { name: "intake_entity", selector: { entity: { filter: { domain: INTAKE_DOMAINS } } } },
        { name: "intake_name", selector: { text: {} } },
        {
          name: "intake_positions",
          // A Home Assistant that does not know the fields yet shows an editor of YAML here.
          selector: { object: { multiple: true, label_field: "name", description_field: "state", fields: {
            state: { label: x.t("option.position_state"), required: true, selector: { text: {} } },
            name: { label: x.t("option.position_name"), required: true, selector: { text: {} } },
          } } },
        },
      ],
    },
    {
      name: "filter",
      type: "expandable",
      flatten: true,
      title: x.t("indicator.filter"),
      schema: [number("filter_months", 60, x.t("option.months")), number("filter_warning_days", 365, x.t("option.days")), number("filter_alert_days", 365, x.t("option.days"))],
    },
    {
      name: "humidity",
      type: "expandable",
      flatten: true,
      title: x.t("indicator.humidity"),
      schema: ["humidity_alert_below", "humidity_warning_below", "humidity_warning_above", "humidity_alert_above"].map((name) => number(name, 100, "%")),
    },
  ];
  return {
    schema,
    computeLabel: ({ name, title }: Field) => title ?? x.t(`option.${name}` as TextKey),
    computeHelper: ({ name }: Field): string | undefined => hints[name],
  };
}
