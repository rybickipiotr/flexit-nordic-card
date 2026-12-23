import { css, html, LitElement, nothing, svg } from "lit";
import type { EntityMap } from "./entities.ts";
import { at, axis, clock, cover, hours, line, power, roundUp, spans, type Axis, type Line, type Power, type Raw, type Span } from "./history.ts";
import type { Texts } from "./localize.ts";
import type { Reading } from "./reading.ts";
import { isAlarm, plantState } from "./status.ts";
import type { Hass } from "./types.ts";

const MINUTE = 60_000;
const DAY = 24 * 60 * MINUTE;
const REFRESH_MS = 5 * MINUTE;
const RETRY_MS = MINUTE;
/** One press of an arrow key. */
const STEP = 10 * MINUTE;
const AIR = ["outside", "supply", "extract", "exhaust"] as const;

interface Day {
  start: number;
  axis: Axis;
  lines: { air: (typeof AIR)[number]; line: Line; path: string }[];
  /** The top is zero when the heater did not work. */
  heater: { power: Power[]; top: number; path: string };
  spans: Span[];
}

/** The temperatures of the last 24 hours, with the power of the heater and the states of the unit below them. */
class FlexitNordicCardChart extends LitElement {
  static override properties = {
    hass: { attribute: false },
    map: { attribute: false },
    reading: { attribute: false },
    texts: { attribute: false },
    active: { type: Boolean },
    day: { state: true },
    failed: { state: true },
    cursor: { state: true },
  };

  declare hass?: Hass;
  declare map?: EntityMap;
  declare reading?: Reading;
  declare texts?: Texts;
  /** The card is on the screen; the history is not loaded for nobody. */
  declare active: boolean;
  declare private day?: Day;
  /** There is nothing to draw, so the chart disappears. */
  declare private failed: boolean;
  /** The time that is being read, in milliseconds. */
  declare private cursor?: number;

  private loaded = "";
  private next = 0;
  private timer?: ReturnType<typeof setTimeout>;
  private readonly wake = () => this.requestUpdate();
  /** A finger does not leave the chart like a mouse does, and a drag does not focus it, so there is nothing to blur. */
  private readonly touched = (event: Event) => {
    if (this.cursor !== undefined && !event.composedPath().includes(this.renderRoot.querySelector(".plot")!)) this.clear();
  };

  constructor() {
    super();
    this.active = false;
    this.failed = false;
  }

  override connectedCallback(): void {
    super.connectedCallback();
    document.addEventListener("visibilitychange", this.wake);
    window.addEventListener("pointerdown", this.touched, true);
    this.wake();
    this.schedule();
  }

  override disconnectedCallback(): void {
    super.disconnectedCallback();
    document.removeEventListener("visibilitychange", this.wake);
    window.removeEventListener("pointerdown", this.touched, true);
    clearTimeout(this.timer);
  }

  private schedule(): void {
    clearTimeout(this.timer);
    if (this.isConnected && this.next && this.next !== Infinity) this.timer = setTimeout(this.wake, this.next - Date.now());
  }

  protected override updated(): void {
    // An empty element would still take its gap in the card.
    this.hidden = this.failed;
    const { map, hass } = this;
    if (!hass || !map || !this.active || document.hidden || !this.isConnected) return;
    const ids = [...AIR, "heater" as const, "plantState" as const, "climate" as const].flatMap((key) => map[key] ?? []);
    if (!ids.length || (ids.join() === this.loaded && Date.now() < this.next)) return;
    void this.load(hass, map, ids);
  }

  private async load(hass: Hass, map: EntityMap, ids: string[]): Promise<void> {
    const key = ids.join();
    if (key !== this.loaded) {
      this.day = undefined;
      this.failed = false;
      this.clear();
    }
    this.loaded = key;
    this.next = Infinity;
    const end = Date.now();
    const start = end - DAY;
    let wait = REFRESH_MS;
    try {
      const raw = await hass.callWS<Record<string, Raw>>({
        type: "history/history_during_period",
        start_time: new Date(start).toISOString(),
        end_time: new Date(end).toISOString(),
        entity_ids: ids,
        minimal_response: true,
        no_attributes: true,
        significant_changes_only: false,
      });
      // Meanwhile the card may have got another unit.
      if (key !== this.loaded) return;
      this.day = prepare(raw, map, start, end, hass.states[map.heater ?? ""]?.attributes.unit_of_measurement);
      if (this.cursor !== undefined && this.cursor < start) this.clear();
    } catch {
      if (key !== this.loaded) return;
      // What was loaded before is still true.
      wait = RETRY_MS;
    }
    this.failed = !this.day;
    this.next = Date.now() + wait;
    this.schedule();
  }

  protected override render() {
    const { hass, day, reading: r, texts: x, cursor } = this;
    if (!hass || !r || !x || this.failed) return nothing;
    const time = clock(hass);
    const place = (t: number) => ((t - day!.start) / DAY) * 100;
    const height = (v: number) => ((day!.axis.to - v) / (day!.axis.to - day!.axis.from)) * 100;
    const state = (span: Span) => {
      const entity = hass.states[this.map!.plantState ?? ""];
      return plantState(span.state, entity ? hass.formatEntityState(entity, span.state) : span.state, x);
    };
    const reads = AIR.filter((air) => this.map![air]).map((air) => {
      const shown = day?.lines.find((item) => item.air === air);
      const value = cursor === undefined ? r.temps[air]?.value : shown && at(shown.line, cursor);
      return { air, name: x.t(`air.${air}`), value, text: value === undefined ? "–" : `${x.n(value, 1)}°` };
    });
    const now = <T extends { from: number; to: number }>(items: T[] = []) => items.find(({ from, to }) => from <= cursor! && cursor! < to);
    const heaterW = cursor === undefined ? r.heaterW : now(day?.heater.power)?.w;
    const legend: { key: "heater" | (typeof AIR)[number]; name: string; text: string }[] = reads.map((item) => ({ ...item, key: item.air }));
    if (this.map!.heater) legend.push({ key: "heater", name: x.t("drawing.heater"), text: heaterW === undefined ? "–" : x.watts(heaterW) });
    const top = day?.heater.top ?? 0;
    const topText = top < 1000 ? x.watts(top) : `${x.n(top / 1000, top % 1000 ? 1 : 0)} kW`;
    const span = cursor === undefined ? undefined : now(day?.spans);
    const when = cursor === undefined ? "" : [time.format(cursor), span && state(span).title].filter(Boolean).join(", ");

    return html`<section class=${hass.themes?.darkMode ? "dark" : ""} aria-label=${x.t("chart.name")}>
      <h3>${when.replace(", ", " ") || x.t("chart.name")}</h3>
      <div class="legend">
        ${legend.map(({ key, name, text }) => html`<button class=${key} @click=${() => this.openDetails(key)}><i class=${key}></i><span>${name}</span> <b>${text}</b></button>`)}
      </div>
      <div class="figure">
        <div
          class="plot" role="slider" tabindex="0" aria-label=${x.t("chart.name")} aria-valuemin="0" aria-valuemax="1440"
          aria-valuenow=${cursor === undefined || !day ? 1440 : Math.round((cursor - day.start) / MINUTE)}
          aria-valuetext=${[when, ...legend.map(({ name, text }) => `${name} ${text}`)].filter(Boolean).join(", ")}
          @pointerdown=${this.point} @pointermove=${this.point} @pointerleave=${this.leave} @pointercancel=${this.clear} @keydown=${this.press} @blur=${this.clear}
        >
          ${day
            ? html`<div class="temperatures">
                  ${day.axis.ticks.map((tick) => html`<div class="tick" style="top:${height(tick)}%"><span>${x.n(tick)}°</span></div>`)}
                  <svg viewBox="0 0 1000 100" preserveAspectRatio="none" aria-hidden="true">
                    ${day.lines.map(({ air, path }) => svg`<path class=${air} d=${path}></path>`)}
                  </svg>
                  ${cursor === undefined
                    ? nothing
                    : reads.map(({ air, value }) =>
                        value === undefined ? nothing : html`<div class="dot ${air}" style="left:${place(cursor)}%;top:${height(value)}%"></div>`)}
                </div>
                ${day.heater.power.length
                  ? html`<div class="power">
                      ${day.heater.top ? html`<div class="tick" style="top:0"><span>${topText}</span></div>` : nothing}
                      <div class="tick" style="top:100%"><span>${x.watts(0)}</span></div>
                      <svg viewBox="0 0 1000 100" preserveAspectRatio="none" aria-hidden="true">
                        ${day.heater.path ? svg`<path class="heater" d=${day.heater.path}></path>` : nothing}
                      </svg>
                    </div>`
                  : nothing}
                ${cursor === undefined ? nothing : html`<div class="cursor" style="left:${place(cursor)}%"></div>`}`
            : nothing}
        </div>
        ${day?.spans.length
          ? html`<div class="strip" aria-hidden="true">
              ${day.spans.map((item) => {
                const { severity, title } = state(item);
                return html`<i class=${severity} style="left:${place(item.from)}%;width:${place(item.to) - place(item.from)}%"
                  >${severity === "none" ? nothing : html`<b></b><span>${title}</span>`}</i>`;
              })}
            </div>`
          : nothing}
        <div class="hours">
          ${day
            ? hours(day.start, day.start + DAY, time)
                .filter((t) => place(t) >= EDGE && place(t) <= 100 - EDGE)
                .map((t) => html`<span style="left:${place(t)}%">${time.format(t)}</span>`)
            : nothing}
        </div>
      </div>
    </section>`;
  }

  private read(t: number): void {
    if (!this.day) return;
    this.cursor = Math.min(this.day.start + DAY - MINUTE, Math.max(this.day.start, t));
  }

  private point(event: PointerEvent): void {
    const { left, width } = (event.currentTarget as HTMLElement).getBoundingClientRect();
    if (this.day) this.read(this.day.start + ((event.clientX - left) / width) * DAY);
  }

  /** After a touch the values stay until the next one elsewhere, because the finger was in the way. */
  private leave(event: PointerEvent): void {
    if (event.pointerType === "mouse") this.clear();
  }

  private clear(): void {
    this.cursor = undefined;
  }

  private press(event: KeyboardEvent): void {
    if (!this.day) return;
    const end = this.day.start + DAY;
    const now = this.cursor ?? end;
    const steps: Record<string, number | undefined> = {
      ArrowLeft: now - STEP, ArrowDown: now - STEP, ArrowRight: now + STEP, ArrowUp: now + STEP,
      PageDown: now - 6 * STEP, PageUp: now + 6 * STEP, Home: this.day.start, End: end,
    };
    if (event.key === "Escape") this.clear();
    const t = steps[event.key];
    if (t === undefined) return;
    event.preventDefault();
    this.read(t);
  }

  private openDetails(key: "heater" | (typeof AIR)[number]): void {
    this.dispatchEvent(
      new CustomEvent("hass-more-info", { detail: { entityId: this.map![key] }, bubbles: true, composed: true }),
    );
  }

  static override styles = css`
    :host { display: block; }
    :host([hidden]) { display: none; }
    section {
      --outside: #257de0;
      --supply: #ec4647;
      --extract: #f2a600;
      --exhaust: #00b894;
    }
    section.dark {
      --outside: #338ced;
      --extract: #d28e05;
      --exhaust: #00a888;
    }
    .outside { --line: var(--outside); }
    .supply { --line: var(--supply); }
    .extract { --line: var(--extract); }
    .exhaust { --line: var(--exhaust); }
    .heater { --line: var(--secondary-text-color); }
    h3 { margin: 0; overflow: hidden; font-size: 16px; font-weight: 500; text-align: center; text-overflow: ellipsis; white-space: nowrap; }
    .legend { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(150px, 50% - 6px), 1fr)); gap: 0 12px; margin: 4px 0 8px; }
    button {
      display: flex;
      align-items: center;
      gap: 6px;
      min-height: 32px;
      padding: 0;
      border: 0;
      border-radius: 4px;
      background: none;
      color: inherit;
      font: inherit;
      cursor: pointer;
    }
    button i { flex: none; width: 12px; height: 3px; border-radius: 2px; background: var(--line); }
    button i.heater { height: 10px; }
    /* On a narrow screen it is alone in its row. */
    button.heater { min-width: max-content; }
    button span, button b { white-space: nowrap; }
    button b { font-weight: 500; font-variant-numeric: tabular-nums; }
    button:focus-visible, .plot:focus-visible { outline: 2px solid var(--primary-color); outline-offset: 2px; }
    /* Time goes from left to right in every language. */
    .figure { direction: ltr; margin-left: 46px; }
    .plot { position: relative; min-height: 180px; touch-action: pan-y; cursor: crosshair; }
    .temperatures { position: relative; height: 180px; }
    .power { position: relative; height: 36px; margin-top: 22px; }
    .plot > * { pointer-events: none; }
    svg { position: absolute; inset: 0; width: 100%; height: 100%; overflow: visible; }
    path { fill: none; stroke: var(--line); stroke-width: 2; stroke-linejoin: round; stroke-linecap: round; vector-effect: non-scaling-stroke; }
    path.heater { fill: var(--line); stroke-width: 1; }
    .tick { position: absolute; inset-inline: 0; height: 1px; background: var(--divider-color, #8884); }
    .tick span { position: absolute; right: calc(100% + 8px); top: -8px; line-height: 16px; white-space: nowrap; }
    .tick span, .hours { font-size: 12px; color: var(--secondary-text-color); font-variant-numeric: tabular-nums; }
    .cursor { position: absolute; inset-block: 0; width: 1px; background: var(--secondary-text-color); }
    .dot {
      position: absolute;
      width: 8px;
      height: 8px;
      margin: -4px;
      border-radius: 50%;
      background: var(--line);
      box-shadow: 0 0 0 2px var(--card-background-color);
    }
    .strip { position: relative; height: 20px; margin-top: 12px; border-radius: 4px; overflow: hidden; }
    /* A name that does not fit wraps under the empty box, out of sight. */
    .strip i { position: absolute; top: 0; display: flex; flex-wrap: wrap; box-sizing: border-box; min-width: 2px; height: 20px; overflow: hidden; background: var(--divider-color, #8884); }
    .strip b { width: 1px; height: 20px; }
    .strip span { margin-inline: 5px; color: #fff; font-size: 12px; font-style: normal; line-height: 20px; white-space: nowrap; }
    .strip .info { background: #1b64be; }
    .strip .warning { background: #a63d0a; }
    .strip .alert { background: #8f1f20; }
    .hours { position: relative; height: 16px; margin-top: 4px; line-height: 16px; }
    .hours span { position: absolute; transform: translateX(-50%); white-space: nowrap; }
  `;
}

/** An hour closer to the edge than this percentage would not fit. */
const EDGE = 4;

function prepare(raw: Record<string, Raw | undefined>, map: EntityMap, start: number, end: number, unit: unknown): Day | undefined {
  const lines = AIR.map((air) => ({ air, line: line(raw[map[air] ?? ""], start, end) })).filter((item) => item.line.length);
  if (!lines.length) return undefined;
  let [min, max] = [Infinity, -Infinity];
  for (const { v } of lines.flatMap((item) => item.line.flat())) [min, max] = [Math.min(min, v), Math.max(max, v)];
  const scale = axis(min, max);
  const x = (t: number) => (((t - start) / DAY) * 1000).toFixed(1);
  const path = (parts: Line) =>
    parts.map((part) => `M${part.map(({ t, v }) =>
      `${x(t)} ${(((scale.to - v) / (scale.to - scale.from)) * 100).toFixed(2)}`).join("L")}`).join("");
  const heater = power(raw[map.heater ?? ""], start, end, unit);
  const top = roundUp(Math.max(0, ...heater.map(({ w }) => w)));
  const bars = heater.filter(({ w }) => w > 0).map(({ from, to, w }) => `M${x(from)} 100V${(100 - (w / top) * 100).toFixed(1)}H${x(to)}V100Z`);
  return {
    start,
    heater: { power: heater, top, path: bars.join("") },
    axis: scale,
    lines: lines.map((item) => ({ ...item, path: path(item.line) })),
    spans: cover(spans(raw[map.plantState ?? ""], start, end), spans(raw[map.climate ?? ""], start, end).filter(({ state }) => state === "off"), isAlarm),
  };
}

const NAME = "flexit-nordic-card-chart";
if (!customElements.get(NAME)) customElements.define(NAME, FlexitNordicCardChart);
