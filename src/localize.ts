import en from "./translations/en.json" with { type: "json" };
import pl from "./translations/pl.json" with { type: "json" };

export interface Translation {
  [key: string]: string | Translation;
}

/** A new language needs only its own file in translations/ and its name here. What it lacks is shown in English. */
export const LANGUAGES: Record<string, Translation> = { en, pl };

type Keys<T> = { [K in keyof T & string]: T[K] extends string ? K : `${K}.${Keys<T[K]>}` }[keyof T & string];
export type TextKey = Keys<typeof en>;

export interface Texts {
  t(key: TextKey, vars?: Record<string, string | number>): string;
  /** Formats a number with a fixed number of decimals. */
  n(value: number, decimals?: number): string;
  /** Formats a percentage the way Home Assistant does: "35%" or "35 %", depending on the language. */
  p(value: number): string;
  watts(value: number): string;
  /** Formats hours as days and hours. */
  time(hours: number): string;
}

export function find(key: TextKey, translation: Translation): string {
  const [section, name] = key.split(".") as [string, string];
  const text = (table: Translation) => (table[section] as Translation | undefined)?.[name] as string | undefined;
  return text(translation) ?? text(en)!;
}

/** The texts in the language that the user has chosen in Home Assistant. */
export function texts(language: string): Texts {
  const known = [language, language.split("-")[0]!].find((code) => code in LANGUAGES) ?? "en";
  const n = (value: number, decimals = 0) =>
    new Intl.NumberFormat(language, {
      minimumFractionDigits: decimals,
      maximumFractionDigits: decimals,
      useGrouping: false,
    }).format(value);
  // In the language of the texts, because it becomes a part of them.
  const unit = (value: number, name: "day" | "hour") =>
    new Intl.NumberFormat(known, { style: "unit", unit: name, unitDisplay: "short", useGrouping: false }).format(value);
  return {
    t: (key, vars = {}) =>
      find(key, LANGUAGES[known]!).replace(/\{(\w+)\}/g, (_, name: string) => String(vars[name])),
    n,
    p: (value) =>
      new Intl.NumberFormat(language, { style: "percent", maximumFractionDigits: 0 }).format(value / 100),
    watts: (value) => (value < 1000 ? `${n(value)} W` : `${n(value / 1000, 2)} kW`),
    time: (hours) => {
      const whole = Math.round(hours);
      const days = Math.floor(whole / 24);
      const rest = whole % 24;
      return [days && unit(days, "day"), (rest || !days) && unit(rest, "hour")].filter(Boolean).join(" ");
    },
  };
}
