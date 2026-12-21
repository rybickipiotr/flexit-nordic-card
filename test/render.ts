import { nothing, type TemplateResult } from "lit";

/** Turns a template into markup without a DOM; event listeners are left out. */
export function flatten(value: unknown): string {
  if (value === nothing || value === undefined || value === null) return "";
  if (typeof value === "function" || typeof value === "boolean") return "";
  if (Array.isArray(value)) return value.map(flatten).join("");
  if (typeof value === "object" && "strings" in value) {
    const { strings, values } = value as TemplateResult;
    return strings.map((text, i) => text + flatten(values[i])).join("");
  }
  return String(value);
}

/** The labels of a drawing with their horizontal position, from left to right. */
export function labels(markup: string): { text: string; x: number }[] {
  return [...markup.matchAll(/<text[^>]*\sx="?([\d.]+)"?[^>]*>([^<]*)<\/text>/g)]
    .map(([, x, text]) => ({ x: Number(x), text: text!.trim() }))
    .sort((a, b) => a.x - b.x);
}
