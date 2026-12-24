import { html, LitElement, nothing, svg, type PropertyValues } from "lit";
import { live } from "lit/directives/live.js";
import { charted } from "./chart.ts";
import { drawing } from "./draw/index.ts";
import { CONFIRM_MS, Drafts } from "./drafts.ts";
import { findEntities, pickDevice, suggestion, type EntityMap, type Key } from "./entities.ts";
import { form } from "./form.ts";
import { texts, type TextKey, type Texts } from "./localize.ts";
import { intake, type Intake, type Position } from "./intake.ts";
import { filterLimits, humidityLimits, indicators, levels, type Indicator, type Scale } from "./indicators.ts";
import { resolveUnit } from "./model.ts";
import { activeMode, availableModes, commands, failure } from "./modes.ts";
import { read, type Reading } from "./reading.ts";
import { fit, saveCall, settings, target, type FanRow, type Group, type NumberControl, type Setting, type Value } from "./settings.ts";
import { headline } from "./status.ts";
import { styles } from "./styles.ts";
import type { CardConfig, DeviceEntry, Hass, Mode, Section } from "./types.ts";

const NAME = "flexit-nordic-card";
const MORE_ICON = "M7.41 8.59 12 13.17l4.59-4.58L18 10l-6 6-6-6z";
const ALERT_ICON = "M13 14H11V9H13M13 18H11V16H13M1 21H23L12 2L1 21Z";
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
    open: { state: true },
    chartOpen: { state: true },
    visible: { state: true },
    settingMessage: { state: true },
    moving: { state: true },
    intakeMessage: { state: true },
  };

  declare hass?: Hass;
  declare config?: CardConfig;
  /** The mode that was asked for, until the unit reports it. */
  declare pending?: Mode;
  /** Commands are being sent. */
  declare busy: boolean;
  declare confirmOff: boolean;
  declare message?: string;
  /** The settings are unfolded. */
  declare open: boolean;
  /** The charts are unfolded. */
  declare chartOpen: boolean;
  /** What went wrong with a setting, and which one it was. */
  declare settingMessage?: { label: string; text: string };
  /** The position of the intake valve that was asked for, until its entity reports it. */
  declare moving?: string;
  declare intakeMessage?: string;
  /** The card is on the screen. */
  declare visible: boolean;

  private watched: string[] = [];
  private timer?: ReturnType<typeof setTimeout>;
  /** The last state of the intake valve. */
  private position?: string;
  private intakeTimer?: ReturnType<typeof setTimeout>;
  private questionTimer?: ReturnType<typeof setTimeout>;
  /** The last mode that the unit reported. */
  private mode?: Mode;
  private failedAt = 0;
  private observer?: IntersectionObserver;
  private readonly drafts = new Drafts({
    find: (id) => this.settings().find((setting) => setting.id === id),
    save: (setting, value) => {
      const { domain, service, data } = saveCall(setting, value);
      return this.hass!.callService(domain, service, data);
    },
    changed: () => this.requestUpdate(),
    failed: (name, error) => {
      const x = texts(this.hass!.locale.language);
      const text = error
        ? x.t("error.setting", { name, reason: failure(error) ?? x.t("error.connection") })
        : x.t("error.setting_timeout", { name });
      this.settingMessage = { label: name, text };
    },
  });

  constructor() {
    super();
    this.busy = false;
    this.confirmOff = false;
    this.open = false;
    this.chartOpen = false;
    this.visible = false;
  }

  setConfig(given: CardConfig): void {
    // An option without a value, as in "filter_months:", means the default.
    const config: CardConfig = Object.fromEntries(Object.entries(given).filter(([, value]) => value !== null && (value as unknown) !== ""));
    if (config.orientation && !["auto", "left", "right"].includes(config.orientation)) {
      throw new Error("orientation must be auto, left or right");
    }
    if (config.show_settings !== undefined && typeof config.show_settings !== "boolean") {
      throw new Error("show_settings must be true or false");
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
    if (config.intake_positions !== undefined && !Array.isArray(config.intake_positions)) {
      throw new Error("intake_positions must be a list, each item with a state and a name");
    }
    this.config = config;
  }

  static getStubConfig(): CardConfig {
    return {};
  }

  /** Home Assistant builds the editor from this; it asks without telling the language, but puts it on the page. */
  static getConfigForm() {
    return form(document.documentElement.lang || navigator.language);
  }

  getCardSize(): number {
    return 12;
  }

  getGridOptions() {
    return { columns: 12, min_columns: 6, rows: "auto" };
  }

  override connectedCallback(): void {
    super.connectedCallback();
    this.observer = new IntersectionObserver((entries) => {
      this.visible = entries.at(-1)!.isIntersecting;
      this.toggleAttribute("paused", !this.visible);
    });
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
      before.themes !== now.themes ||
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
    const shown = (section: Section) => !config.hide?.includes(section);
    const valve = intake(hass, config, x);
    const r = read(hass, map, config);
    const groups = config.read_only || config.show_settings === false || !shown("settings") ? [] : settings(hass, device.id, r, x);
    const temperature = shown("temperature") ? target(hass, device.id, r, x) : undefined;
    this.watched = [
      ...Object.values(map),
      ...groups.flatMap((group) => group.settings.map((setting) => setting.entity)),
      ...(temperature ? [temperature.entity] : []),
      ...(config.power_entity ? [config.power_entity] : []),
      ...(config.intake_entity ? [config.intake_entity] : []),
    ];
    const side = [
      // Without this the card of an offline unit would be a mystery.
      shown("status") || !r.online ? this.renderStatus(r, x) : nothing,
      temperature ? this.renderTarget(temperature, x) : nothing,
      shown("modes") && !config.read_only && r.online ? this.renderModes(r, map, x) : nothing,
      valve ? this.renderIntake(valve, x) : nothing,
      shown("indicators") ? this.renderIndicators(r, map, x) : nothing,
    ].filter((part) => part !== nothing);

    return html`<ha-card>
      <div class="content ${shown("drawing") && side.length ? "both" : ""}">
        ${shown("drawing") ? this.renderDrawing(r, map, device, x) : nothing}
        ${side.length ? html`<div class="side">${side}</div>` : nothing}
        ${shown("chart") && charted(map)
          ? html`<section class="history">
              ${this.renderToggle(x.t("chart.name"), this.chartOpen, () => (this.chartOpen = !this.chartOpen))}
              ${this.chartOpen
                ? html`<flexit-nordic-card-chart
                    .hass=${hass} .map=${map} .reading=${r} .texts=${x} .active=${this.visible}
                  ></flexit-nordic-card-chart>`
                : nothing}
            </section>`
          : nothing}
        ${groups.length ? this.renderSettings(groups, temperature, x) : nothing}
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
          ${severity === "none" ? html`<span>${x.t("state.name")}</span> <b>${title}</b>` : `${x.t("state.name")}: ${title}`}
        </strong>
        ${text ? html`<p>${text}</p>` : nothing}
      </section>
      ${filter ? html`<p class="notice">${filter}</p>` : nothing}`;
  }

  private renderTarget(setting: Setting, x: Texts) {
    const name = x.t("settings.temperature");
    if (this.config!.read_only) {
      const { value, decimals, unit } = setting.control as NumberControl;
      return html`<section class="indicators">
        <div class="indicator"><button class="row" @click=${() => this.openDetails(setting.entity)}><span>${name}</span><b>${x.n(value, decimals)} ${unit}</b></button></div>
      </section>`;
    }
    const message = this.settingMessage?.label === setting.label ? this.settingMessage.text : undefined;
    return html`<section>
      <div class="setting target"><h3>${name}</h3>${this.renderControl(setting, x)}</div>
      ${message ? html`<p class="notice" role="alert">${message}</p>` : nothing}
    </section>`;
  }

  private renderModes(r: Reading, map: EntityMap, x: Texts) {
    const active = activeMode(r);
    // The next commands depend on the mode that the unit is in, so they have to wait until it is known.
    const waiting = this.pending !== undefined;
    const selected = this.pending ?? active;
    return html`<section>
      <h3>${x.t("modes.name")}</h3>
      <div class="modes">
        ${availableModes(r).map((mode) => {
          return html`<button
            aria-pressed=${mode === selected}
            class=${waiting && mode === selected ? "waiting" : ""}
            ?disabled=${this.busy || waiting}
            @click=${() => this.choose(mode, r, map, x)}
          >
            ${x.t(`mode.${mode}` as TextKey)}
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

  private renderIntake(valve: Intake, x: Texts) {
    const { name, value, positions, ready } = valve;
    if (this.config!.read_only || !positions.length) {
      return html`<section class="indicators">
        <div class="indicator"><button class="row" @click=${() => this.openDetails(valve.entity)}><span>${name}</span><b>${value}</b></button></div>
      </section>`;
    }
    return html`<section>
      <h3>${name}</h3>
      <div class="modes">
        ${positions.map((position) => {
          const selected = this.moving === undefined ? position.active : position.state === this.moving;
          return html`<button
            aria-pressed=${selected} class=${selected && this.moving !== undefined ? "waiting" : ""} ?disabled=${!ready}
            @click=${() => selected || this.move(valve, position, x)}
          >${position.name}</button>`;
        })}
      </div>
      ${this.intakeMessage ? html`<p class="notice confirm" role="alert">${this.intakeMessage}</p>` : nothing}
    </section>`;
  }

  private async move({ name }: Intake, { state, call }: Position, x: Texts): Promise<void> {
    this.intakeMessage = undefined;
    clearTimeout(this.intakeTimer);
    this.moving = state;
    const stop = (message: string) => {
      // The user may have chosen another position in the meantime.
      if (this.moving !== state) return;
      this.moving = undefined;
      this.intakeMessage = message;
    };
    this.intakeTimer = setTimeout(() => stop(x.t("error.intake_timeout", { name })), CONFIRM_MS);
    try {
      await this.hass!.callService(call.domain, call.service, call.data);
    } catch (error) {
      stop(x.t("error.setting", { name, reason: failure(error) ?? x.t("error.connection") }));
    }
  }

  private renderIndicators(r: Reading, map: EntityMap, x: Texts) {
    const list = indicators(r, this.config!, x);
    if (!list.length) return nothing;
    const entity = (item: Indicator) => (item.entity ? map[item.entity] : this.config!.power_entity);
    return html`<section class="indicators">
      ${list.map(
        (item) => html`<div class="indicator ${item.tone ?? ""}">
          <button class="row" @click=${() => this.openDetails(entity(item))}><span>${item.name}</span><b>${item.value}</b></button>
          ${item.scale
            ? this.renderScale(item.scale)
            : item.percent === undefined
              ? nothing
              : html`<div class="bar"><i style="width:${item.percent}%"></i></div>`}
          ${item.note ? html`<small>${item.note}</small>` : nothing}
        </div>`,
      )}
    </section>`;
  }

  private renderScale({ zones, limits, at }: Scale) {
    return html`<div class="scale" aria-hidden="true">
      ${zones.map(({ tone, from, to, on }) => html`<i class="${tone} ${on ? "on" : ""}" style="left:${from}%;width:${to - from}%"></i>`)}
      <div class="now" style="left:${at}%"></div>
      ${limits.map((limit) => html`<span style="left:${limit}%">${limit}</span>`)}
    </div>`;
  }

  /** The button of a part that is folded until it is wanted. */
  private renderToggle(name: string, open: boolean, toggle: () => void) {
    return html`<button class="toggle" aria-expanded=${open} @click=${toggle}>
      ${name}
      <svg viewBox="0 0 24 24" aria-hidden="true">${svg`<path d=${MORE_ICON}></path>`}</svg>
    </button>`;
  }

  private renderSettings(groups: Group[], temperature: Setting | undefined, x: Texts) {
    // The temperature above the modes says it itself.
    const message = this.settingMessage?.label === temperature?.label ? undefined : this.settingMessage?.text;
    return html`<section class="settings">
      ${this.renderToggle(x.t("settings.name"), this.open, () => (this.open = !this.open))}
      ${message ? html`<p class="notice" role="alert">${message}</p>` : nothing}
      ${this.open
        ? html`<div class="groups">
            ${groups.map(
              (group) => html`<fieldset>
                <legend>${group.name}</legend>
                ${group.rows ? this.renderFans(group.rows, x) : group.settings.map((setting) => this.renderSetting(setting, x))}
              </fieldset>`,
            )}
          </div>`
        : nothing}
    </section>`;
  }

  private renderFans(rows: FanRow[], x: Texts) {
    const cell = (setting: Setting | undefined) => html`<div>${setting ? this.renderControl(setting, x) : nothing}</div>`;
    return html`<div class="fans">
      <span></span><span class="head">${x.t("air.supply")}</span><span class="head">${x.t("air.extract")}</span>
      ${rows.map((row) => html`<div class="fan ${row.active ? "active" : ""}"><span class="mode">${row.name}</span>${cell(row.supply)}${cell(row.extract)}</div>`)}
    </div>`;
  }

  private renderSetting(setting: Setting, x: Texts) {
    return html`<div class="setting ${setting.control.kind === "select" ? "wide" : ""} ${setting.active ? "active" : ""}"><span>${setting.name}</span>${this.renderControl(setting, x)}</div>`;
  }

  private renderControl(setting: Setting, x: Texts) {
    const { control, label } = setting;
    const waiting = this.drafts.waiting(setting.id) ? "waiting" : "";
    const value = this.drafts.value(setting);
    switch (control.kind) {
      case "switch":
        return html`<button
          class="switch ${waiting}" role="switch" aria-label=${label} aria-checked=${value as boolean}
          @click=${() => this.save(setting, !value, 0)}
        ><i></i></button>`;
      case "select":
        return html`<select
          class=${waiting} aria-label=${label}
          @change=${(event: Event) => this.save(setting, (event.target as HTMLSelectElement).value, 0)}
        >
          ${control.options.map(([option, text]) => html`<option value=${option} .selected=${live(option === value)}>${text}</option>`)}
        </select>`;
      case "number":
        return this.renderNumber(setting, control, value as number, waiting, x);
    }
  }

  private renderNumber(setting: Setting, control: NumberControl, value: number, waiting: string, x: Texts) {
    const { min, max, step, decimals, unit } = control;
    const name = setting.label;
    const move = (steps: number) => this.save(setting, fit(control, value + steps * step));
    const type = (event: Event) => {
      const input = event.target as HTMLInputElement;
      const typed = input.valueAsNumber;
      const next = Number.isNaN(typed) ? value : fit(control, typed);
      // The same value again does not render, so what was typed has to go here.
      input.value = next.toFixed(decimals);
      // Leaving the view also ends the typing, but maybe in the middle of a number. The field is gone a moment later.
      queueMicrotask(() => {
        if (input.isConnected) this.save(setting, next);
      });
    };
    return html`<div class="number ${waiting}">
      <button aria-label=${x.t("settings.less", { name })} ?disabled=${value <= min} @click=${() => move(-1)}>−</button>
      <label>
        <input
          type="number" inputmode=${min < 0 ? "text" : decimals ? "decimal" : "numeric"} aria-label=${name}
          style="width: ${Math.max(4, min.toFixed(decimals).length, max.toFixed(decimals).length)}ch"
          min=${min} max=${max} step=${step} .value=${value.toFixed(decimals)} @change=${type}
        />
        ${unit ? html`<span>${unit}</span>` : nothing}
      </label>
      <button aria-label=${x.t("settings.more", { name })} ?disabled=${value >= max} @click=${() => move(1)}>+</button>
    </div>`;
  }

  private save(setting: Setting, value: Value, delay?: number): void {
    this.settingMessage = undefined;
    this.drafts.set(setting, value, delay);
  }

  /** Everything that can be set, also when it is not on the screen. */
  private settings(): Setting[] {
    const { hass, config } = this;
    const device = hass && config && pickDevice(hass, config).device;
    if (!device) return [];
    const r = read(hass, findEntities(hass, device.id, config.entities), config);
    const x = texts(hass.locale.language);
    return [target(hass, device.id, r, x) ?? [], settings(hass, device.id, r, x).flatMap((group) => group.settings)].flat();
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
    this.drafts.settle();
    const position = this.hass.states[this.config.intake_entity ?? ""]?.state;
    if (position !== this.position) {
      this.position = position;
      this.intakeMessage = undefined;
    }
    if (position !== undefined && position === this.moving) {
      clearTimeout(this.intakeTimer);
      this.moving = undefined;
    }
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
  getEntitySuggestion: suggestion,
});
