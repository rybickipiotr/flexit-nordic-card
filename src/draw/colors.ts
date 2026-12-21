/** Air temperature in Celsius and its colour, from frost to a hot day. */
const SCALE: [c: number, r: number, g: number, b: number][] = [
  [-15, 45, 98, 200],
  [0, 70, 150, 226],
  [10, 92, 188, 208],
  [18, 230, 190, 100],
  [23, 238, 145, 66],
  [28, 224, 84, 44],
];

export function tempColor(c: number): string {
  const last = SCALE.length - 1;
  const clamped = Math.min(Math.max(c, SCALE[0]![0]), SCALE[last]![0]);
  const i = Math.min(SCALE.findLastIndex(([from]) => from <= clamped), last - 1);
  const [from, ...low] = SCALE[i]!;
  const [to, ...high] = SCALE[i + 1]!;
  const share = (clamped - from) / (to - from);
  return `rgb(${low.map((value, j) => Math.round(value + (high[j]! - value) * share)).join(",")})`;
}
