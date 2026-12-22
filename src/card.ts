import { html, LitElement, nothing, svg, type PropertyValues } from "lit";
import { drawing } from "./draw/index.ts";
import { findEntities, pickDevice, type EntityMap, type Key } from "./entities.ts";
import { texts, type TextKey, type Texts } from "./localize.ts";
import { filterLimits, humidityLimits, indicators, levels, type Indicator } from "./indicators.ts";
import { resolveUnit } from "./model.ts";
import { activeMode, availableModes, commands, failure } from "./modes.ts";
import { read, type Reading } from "./reading.ts";
import { headline } from "./status.ts";
import { styles } from "./styles.ts";
import type { CardConfig, DeviceEntry, Hass, Mode, Section } from "./types.ts";

const NAME = "flexit-nordic-card";
const ALERT_ICON = "M13 14H11V9H13M13 18H11V16H13M1 21H23L12 2L1 21Z";
/** The integration polls the unit every minute; two missed polls mean that the change did not work. */
const CONFIRM_MS = 130_000;
/** A question that nobody answers must not wait for a stray tap. */
const QUESTION_MS = 30_000;
/** The effect of the commands before a failed one arrives after the error. */
const LATE_MS = 5_000;

class FlexitNordicCard extends LitElement {
  static override styles = styles;
  static override properties = {
    hass: { attribute: false },
    config: { state: true },
    pending: { state: true },
    busy: { state: true },
    confirmOff: { state: true },
    message: { state: true },
  };

  declare hass?: Hass;
  declare config?: CardConfig;
  /** The mode that was asked for, until the unit reports it. */
  declare pending?: Mode;
  /** Commands are being sent. */
  declare busy: boolean;
  declare confirmOff: boolean;
  declare message?: string;

  private watched: string[] = [];
  private timer?: ReturnType<typeof setTimeout>;
  private questionTimer?: ReturnType<typeof setTimeout>;
  /** The last mode that the unit reported. */
  private mode?: Mode;
  private failedAt = 0;
  private observer?: IntersectionObserver;

  constructor() {
    super();
    this.busy = false;
    this.confirmOff = false;
  }

  setConfig(config: CardConfig): void {
    if (config.orientation && !["auto", "left", "right"].includes(config.orientation)) {
      throw new Error("orientation must be auto, left or right");
    }
    const { warning, alert } = filterLimits(config);
    if (!Number.isFinite(warning) || !Number.isFinite(alert) || warning < alert) {
      throw new Error("filter_warning_days and filter_alert_days must be numbers, the first not lower than the second");
    }
    const limits = humidityLimits(config);
    if (!limits.every((limit, i) => Number.isFinite(limit) && (i === 0 || limit >= limits[i - 1]!))) {
      throw new Error(
        "humidity_alert_below, humidity_warning_below, humidity_warning_above and humidity_alert_above must be numbers, none lower than the one before",
      );
    }
    this.config = config;
  }

  static getStubConfig(): CardConfig {
    return {};
  }

  getCardSize(): number {
    return 12;
  }

  getGridOptions() {
    return { columns: 12, min_columns: 6, rows: "auto" };
  }

  override connectedCallback(): void {
    super.connectedCallback();
    this.observer = new IntersectionObserver(([entry]) => this.toggleAttribute("paused", !entry!.isIntersecting));
    this.observer.observe(this);
  }

  override disconnectedCallback(): void {
    super.disconnectedCallback();
    // The timers go on: Home Assistant shows the same card again after a change of the view.
    this.observer?.disconnect();
  }

  /** Home Assistant sets hass on every change in the house; only the unit's own entities matter here. */
  protected override shouldUpdate(changed: PropertyValues): boolean {
    const before = changed.get("hass") as Hass | undefined;
    const now = this.hass;
    if (changed.size > 1 || !before || !now) return true;
    return (
      before.entities !== now.entities ||
      before.devices !== now.devices ||
      before.locale !== now.locale ||
      before.formatEntityState !== now.formatEntityState ||
      this.watched.some((id) => before.states[id] !== now.states[id])
    );
  }

  protected override render() {
    const { hass, config } = this;
    if (!hass || !config) return nothing;
    const x = texts(hass.locale.language);
    const { device, error } = pickDevice(hass, config);
    if (!device) {
      const text = x.t(`error.${error!}`, { id: config.device_id ?? "" });
      return html`<ha-card><div class="content"><p class="notice" role="alert">${text}</p></div></ha-card>`;
    }

    const map = findEntities(hass, device.id, config.entities);
    this.watched = [...Object.values(map), ...(config.power_entity ? [config.power_entity] : [])];
    const r = read(hass, map, config);
    const shown = (section: Section) => !config.hide?.includes(section);
    const side = [
      shown("status") ? this.renderStatus(r, x) : nothing,
      shown("modes") && !config.read_only && r.online ? this.renderModes(r, map, x) : nothing,
      shown("indicators") ? this.renderIndicators(r, map, x) : nothing,
    ].filter((part) => part !== nothing);

    return html`<ha-card>
      <div class="content ${shown("drawing") && side.length ? "both" : ""}">
        ${shown("drawing") ? this.renderDrawing(r, map, device, x) : nothing}
        ${side.length ? html`<div class="side">${side}</div>` : nothing}
      </div>
    </ha-card>`;
  }

  private renderDrawing(r: Reading, map: EntityMap, device: DeviceEntry, x: Texts) {
    const unit = resolveUnit(device, this.config!.orientation);
    const view = {
      r,
      x,
      levels: levels(r, this.config!),
      tap: (key: Key) => this.openDetails(map[key]),
    };
    return html`<section aria-label=${x.t("drawing.name")}>
      <h2>${device.name_by_user || device.name} <span>${unit.model}</span></h2>
      ${drawing(unit, view)}
      ${unit.family === "neutral" && unit.model
        ? html`<p class="notice">${x.t("drawing.unknown_model", { model: unit.model })}</p>`
        : nothing}
    </section>`;
  }

  private renderStatus(r: Reading, x: Texts) {
    const { severity, title, text, filter } = headline(r, x);
    const icon = severity === "alert" || severity === "warning";
    return html`<section class="status ${severity}">
        <strong>
          ${icon ? html`<svg viewBox="0 0 24 24" aria-hidden="true">${svg`<path d=${ALERT_ICON}></path>`}</svg>` : nothing}
          ${title}
        </strong>
        ${text ? html`<p>${text}</p>` : nothing}
      </section>
      ${filter ? html`<p class="notice">${filter}</p>` : nothing}`;
  }

  private renderModes(r: Reading, map: EntityMap, x: Texts) {
    const active = activeMode(r);
    // The next commands depend on the mode that the unit is in, so they have to wait until it is known.
    const waiting = this.pending !== undefined;
    const selected = this.pending ?? active;
    return html`<section>
      <h3>${x.t("modes.name")} <span>${x.t("modes.fans")}</span></h3>
      <div class="modes">
        ${availableModes(r).map((mode) => {
          const { supply, extract } = r.setpoints[mode] ?? {};
          return html`<button
            aria-pressed=${mode === selected}
            class=${waiting && mode === selected ? "waiting" : ""}
            ?disabled=${this.busy || waiting}
            @click=${() => this.choose(mode, r, map, x)}
          >
            ${x.t(`mode.${mode}` as TextKey)}
            ${supply !== undefined && extract !== undefined
              ? html`<small>${x.n(supply)} / ${x.p(extract)}</small>`
              : nothing}
          </button>`;
        })}
      </div>
      ${waiting ? html`<p class="hint" role="status">${x.t("modes.waiting")}</p>` : nothing}
      ${this.confirmOff
        ? html`<div class="confirm">
            <p>${x.t("off.confirm")}</p>
            <button class="danger" @click=${() => this.change("off", r, map, x)}>${x.t("off.yes")}</button>
            <button @click=${() => (this.confirmOff = false)}>${x.t("off.no")}</button>
          </div>`
        : nothing}
      ${this.message ? html`<p class="notice confirm" role="alert">${this.message}</p>` : nothing}
    </section>`;
  }

  private renderIndicators(r: Reading, map: EntityMap, x: Texts) {
    const list = indicators(r, this.config!, x);
    if (!list.length) return nothing;
    const entity = (item: Indicator) => (item.entity ? map[item.entity] : this.config!.power_entity);
    return html`<section class="indicators">
      ${list.map(
        (item) => html`<div class="indicator ${item.tone ?? ""}">
          <button class="row" @click=${() => this.openDetails(entity(item))}><span>${item.name}</span><b>${item.value}</b></button>
          ${item.percent === undefined
            ? nothing
            : html`<div class="bar"><i style="width:${item.percent}%"></i></div>`}
          ${item.note ? html`<small>${item.note}</small>` : nothing}
          ${item.detail ? html`<details><summary>${x.t("indicator.details")}</summary>${item.detail}</details>` : nothing}
        </div>`,
      )}
    </section>`;
  }

  private choose(mode: Mode, r: Reading, map: EntityMap, x: Texts): void {
    clearTimeout(this.questionTimer);
    this.confirmOff = mode === "off" && !r.off;
    if (this.confirmOff) this.questionTimer = setTimeout(() => (this.confirmOff = false), QUESTION_MS);
    else void this.change(mode, r, map, x);
  }

  private async change(mode: Mode, r: Reading, map: EntityMap, x: Texts): Promise<void> {
    this.confirmOff = false;
    this.message = undefined;
    clearTimeout(this.timer);
    this.pending = mode;
    this.busy = true;
    try {
      for (const { domain, service, data } of commands(r, mode, map)) {
        await this.hass!.callService(domain, service, data);
      }
      this.timer = setTimeout(() => this.expire(x), CONFIRM_MS);
    } catch (error) {
      this.pending = undefined;
      this.failedAt = Date.now();
      this.message = x.t("error.mode", { reason: failure(error) ?? x.t("error.connection") });
    } finally {
      this.busy = false;
    }
  }

  protected override willUpdate(): void {
    if (!this.hass || !this.config) return;
    const { device } = pickDevice(this.hass, this.config);
    if (!device) return;
    const map = findEntities(this.hass, device.id, this.config.entities);
    const mode = activeMode(read(this.hass, map, this.config));
    if (mode === undefined) return;
    if (mode !== this.mode) {
      // What was asked or reported before no longer holds.
      this.mode = mode;
      this.confirmOff = false;
      if (Date.now() - this.failedAt > LATE_MS) this.message = undefined;
    }
    if (mode === this.pending && !this.busy) {
      clearTimeout(this.timer);
      this.pending = undefined;
    }
  }

  private expire(x: Texts): void {
    if (this.pending === undefined) return;
    this.pending = undefined;
    this.message = x.t("error.timeout");
  }

  private openDetails(entityId: string | undefined): void {
    if (!entityId) return;
    this.dispatchEvent(
      new CustomEvent("hass-more-info", { detail: { entityId }, bubbles: true, composed: true }),
    );
  }
}

if (!customElements.get(NAME)) customElements.define(NAME, FlexitNordicCard);

const registry = window as unknown as { customCards?: object[] };
(registry.customCards ??= []).push({
  type: NAME,
  name: "Flexit Nordic",
  description: "Cross-section of a Flexit Nordic ventilation unit with its state and modes",
});
