import { css } from "lit";

export const styles = css`
  :host {
    display: block;
    --fnc-steel: #d9dcde;
    --fnc-steel-dark: #a9aeb2;
    --fnc-inside: #2b2f33;
    --fnc-duct: #8d9398;
    --fnc-track: var(--divider-color, #8884);
  }
  ha-card {
    container-type: inline-size;
    overflow: hidden;
  }
  .content {
    display: flex;
    flex-direction: column;
    gap: 16px;
    padding: 16px;
    color: var(--primary-text-color);
  }
  .side {
    display: flex;
    flex-direction: column;
    gap: 20px;
    min-width: 0;
  }
  @container (min-width: 760px) {
    .content.both {
      display: grid;
      grid-template-columns: 3fr 2fr;
      gap: 24px;
      align-items: start;
    }
  }
  h2, h3, p {
    margin: 0;
  }
  h2 {
    font-size: 20px;
    font-weight: 500;
    line-height: 1.2;
    text-align: center;
  }
  h2 span {
    color: var(--secondary-text-color);
    font-weight: 400;
  }
  h3 {
    font-size: 16px;
    font-weight: 500;
  }

  /* Drawing */
  svg {
    display: block;
    width: 100%;
    max-width: 720px;
    height: auto;
    margin: 12px auto 0;
    font-family: inherit;
  }
  text {
    fill: var(--primary-text-color);
    font-size: 16px;
  }
  text:not([text-anchor]) {
    text-anchor: middle;
  }
  text.big { font-size: 27px; font-weight: 500; }
  text.value { font-size: 20px; font-weight: 500; }
  text.mid { font-size: 16px; font-weight: 500; }
  text.small { font-size: 15px; }
  text.note { font-size: 14px; fill: var(--secondary-text-color); }
  text.dark { fill: #1b1b1b; }
  .light text, text.light { fill: #fff; }
  .good { --fnc-tone: var(--green-color, #4caf50); }
  .warning { --fnc-tone: var(--amber-color, #ffc107); }
  .alert { --fnc-tone: var(--red-color, #f44336); }
  /* The parts behind these labels are dark in every theme. */
  svg .tone text { fill: color-mix(in srgb, var(--fnc-tone) 65%, #fff); }
  .area { fill: transparent; }
  text.narrow { display: none; }
  /* The drawing shrinks with the card, so on a phone it has fewer and larger labels. */
  @container (max-width: 479px) {
    text.wide { display: none; }
    text.narrow { display: inline; }
    text, text.mid { font-size: 22px; }
    text.big { font-size: 32px; }
    text.value { font-size: 26px; }
    /* Without the second line the first one moves to the middle of its display. */
    .boxed text.value { transform: translateY(10px); }
    .content { padding: 12px; }
  }
  .dim { opacity: 0.5; }
  .plate { fill: url(#steel); stroke: #7b848b; stroke-width: 1.5; }
  .display { fill: #14181b; stroke: #7b848b; stroke-width: 1.5; }
  .air, .gap, .flow, .coil { fill: none; stroke-linejoin: round; }
  .air { stroke-width: 40; }
  .gap { stroke: var(--fnc-inside); stroke-width: 50; }
  .flow {
    stroke: #fff;
    stroke-opacity: 0.75;
    stroke-width: 5;
    stroke-linecap: round;
    stroke-dasharray: 0 28;
    animation: flow linear infinite;
  }
  .coil { stroke: #7b848b; stroke-width: 6; stroke-linecap: round; }
  .coil.case { stroke: #20252a; stroke-width: 11; }
  .coil.ready { stroke: #e58a63; }
  .coil.heating { stroke: #ff5a1f; }
  .glow { fill: none; stroke: #ff5a1f; stroke-width: 22; stroke-linecap: round; opacity: 0.55; animation: glow 1.5s ease-in-out infinite alternate; }
  .spin {
    transform-box: fill-box;
    transform-origin: center;
    animation: spin linear infinite;
  }
  .roll { animation: roll linear infinite; }
  svg g { -webkit-tap-highlight-color: transparent; }
  .tap { cursor: pointer; }
  .tap:focus-visible { outline: 2px solid var(--primary-color); outline-offset: 2px; }
  @keyframes glow { to { opacity: 0.2; } }
  @keyframes spin { to { transform: rotate(360deg); } }
  @keyframes flow { to { stroke-dashoffset: -28; } }
  @keyframes roll { to { transform: translateY(20px); } }
  :host([paused]) svg * { animation-play-state: paused; }
  @media (prefers-reduced-motion: reduce) {
    svg * { animation: none !important; }
  }

  /* Status */
  .status {
    display: flex;
    flex-direction: column;
    gap: 4px;
  }
  .status strong {
    font-size: 22px;
    font-weight: 500;
    line-height: 1.2;
    text-wrap: balance;
  }
  /* Nothing special: a row like the indicators. */
  .status.none strong { justify-content: space-between; align-items: baseline; font-size: 16px; }
  .status.none b { font-size: 18px; font-weight: 500; text-align: end; }
  .status:not(.none) {
    padding: 14px 16px;
    border-radius: 12px;
    color: #fff;
  }
  .status.info { background: #1b64be; }
  .status.warning { background: #a63d0a; }
  .status.alert { background: #8f1f20; }
  .status strong { display: flex; gap: 8px; align-items: flex-start; }
  .status svg { flex: none; width: 24px; height: 24px; margin: 1px 0 0; fill: currentColor; }
  .notice {
    padding: 10px 12px;
    border-radius: 8px;
    border-inline-start: 4px solid #d9822b;
    background: var(--secondary-background-color);
  }

  /* Modes */
  .modes {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(104px, 1fr));
    gap: 8px;
    margin-top: 8px;
  }
  /* The user names the positions of the intake valve, maybe with a long word. */
  .modes button { overflow-wrap: anywhere; }
  button {
    min-height: 48px;
    padding: 6px 8px;
    border: 0;
    border-radius: 10px;
    background: var(--secondary-background-color);
    color: var(--primary-text-color);
    font: inherit;
    font-weight: 500;
    line-height: 1.25;
    cursor: pointer;
  }
  button[aria-pressed="true"] {
    background: var(--primary-text-color);
    color: var(--card-background-color, var(--primary-background-color));
  }
  .waiting { animation: wait 1s ease-in-out infinite alternate; }
  button:disabled { cursor: default; }
  button:disabled:not(.waiting) { opacity: 0.5; }
  button:focus-visible { outline: 2px solid var(--primary-color); outline-offset: 2px; }
  button.danger { background: #8f1f20; color: #fff; }
  @keyframes wait { to { opacity: 0.55; } }
  @media (prefers-reduced-motion: reduce) {
    .waiting { animation: none; opacity: 0.75; }
  }
  .hint {
    margin-top: 8px;
    color: var(--secondary-text-color);
  }
  .confirm {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
    align-items: center;
    margin-top: 12px;
  }
  .confirm p { flex: 1 1 100%; }

  /* Charts and settings */
  .content.both > :is(.settings, .history) { grid-column: 1 / -1; }
  .settings, .history { display: flex; flex-direction: column; gap: 12px; }
  .toggle { display: flex; justify-content: center; align-items: center; gap: 4px; }
  .toggle svg { width: 24px; height: 24px; margin: 0; fill: currentColor; }
  .toggle[aria-expanded="true"] svg { transform: rotate(180deg); }
  .groups { column-width: 350px; column-gap: 24px; }
  fieldset { break-inside: avoid; min-width: 0; margin: 0 0 20px; padding: 0; border: 0; }
  legend {
    display: flex;
    align-items: center;
    gap: 12px;
    box-sizing: border-box;
    width: 100%;
    padding: 4px 0 8px;
    font-size: 18px;
    font-weight: 600;
    line-height: 1.3;
    text-align: center;
  }
  legend::before, legend::after { content: ""; flex: 1 0 16px; height: 1px; background: var(--secondary-text-color); }
  .setting {
    display: flex;
    justify-content: space-between;
    align-items: center;
    gap: 4px 12px;
    min-height: 48px;
  }
  .setting > span { flex: 1; }
  .setting.wide { flex-wrap: wrap; }
  .setting.wide > span { flex-basis: 100%; }
  .setting.wide > select { flex: 1; min-width: 0; }
  .fans {
    display: grid;
    grid-template-columns: minmax(min-content, 1fr) auto auto;
    gap: 8px;
    align-items: center;
  }
  .fans .head { color: var(--secondary-text-color); text-align: center; }
  .fan { display: grid; grid-template-columns: subgrid; grid-column: 1 / -1; gap: 8px; align-items: center; }
  /* The mode that the unit is in now: a lighter row, a little wider than its text. */
  .setting.active, .fan.active {
    margin: 0 -8px;
    padding: 0 8px;
    border-radius: 10px;
    background: color-mix(in srgb, var(--primary-text-color) 16%, transparent);
  }
  .fan.active { margin-block: -4px; padding-block: 4px; }
  .number {
    display: inline-flex;
    border-radius: 10px;
    background: var(--secondary-background-color);
  }
  .number button { width: 40px; min-height: 40px; padding: 0; background: none; font-size: 20px; }
  .number label { display: flex; align-items: center; justify-content: center; gap: 2px; min-width: 56px; }
  .number input {
    padding: 8px 0;
    border: 0;
    background: none;
    color: inherit;
    font: inherit;
    font-weight: 500;
    text-align: end;
    appearance: textfield;
  }
  .number input::-webkit-inner-spin-button { display: none; }
  .target .number button { width: 48px; min-height: 48px; font-size: 24px; }
  .target .number input { font-size: 18px; }
  .number span { color: var(--secondary-text-color); }
  .number:focus-within { outline: 2px solid var(--primary-color); }
  .number input:focus { outline: none; }
  select {
    min-height: 40px;
    padding: 6px 8px;
    border: 0;
    border-radius: 10px;
    background: var(--secondary-background-color);
    color: inherit;
    font: inherit;
  }
  option { background: var(--card-background-color); color: var(--primary-text-color); }
  .switch {
    width: 52px;
    min-height: 32px;
    padding: 4px;
    border-radius: 16px;
    text-align: start;
  }
  .switch i { display: block; width: 24px; height: 24px; border-radius: 50%; background: currentColor; }
  .switch[aria-checked="true"] { background: var(--primary-color, #03a9f4); color: #fff; }
  .switch[aria-checked="true"] i { transform: translateX(20px); }
  @container (max-width: 400px) {
    .fans { grid-template-columns: 1fr 1fr; }
    .fans > span:first-child { display: none; }
    .fan { row-gap: 4px; }
    .fans .mode { grid-column: 1 / -1; }
    .fans .head { text-align: start; }
  }

  /* Indicators */
  .indicators {
    display: flex;
    flex-direction: column;
    gap: 14px;
  }
  .indicator .row {
    display: flex;
    justify-content: space-between;
    gap: 12px;
    align-items: baseline;
    width: 100%;
    min-height: 0;
    padding: 0;
    border-radius: 4px;
    background: none;
    font-weight: 400;
    text-align: start;
  }
  .indicator .row b { font-size: 18px; font-weight: 500; white-space: nowrap; }
  .bar {
    position: relative;
    height: 8px;
    margin: 6px 0 4px;
    border-radius: 4px;
    background: var(--fnc-track);
  }
  .bar i { position: absolute; inset: 0 auto 0 0; border-radius: 4px; background: var(--primary-text-color); }
  /* Every range has its colour, the present one is the strongest. */
  .scale { position: relative; height: 34px; margin-top: 4px; }
  .scale i {
    position: absolute;
    top: 5px;
    height: 8px;
    box-sizing: border-box;
    border-inline: 1px solid transparent;
    background: var(--fnc-tone) padding-box;
    opacity: 0.4;
  }
  .scale .on { opacity: 1; }
  .scale i:first-of-type { border-start-start-radius: 4px; border-end-start-radius: 4px; }
  .scale i:last-of-type { border-start-end-radius: 4px; border-end-end-radius: 4px; }
  .scale .now {
    position: absolute;
    top: 0;
    width: 4px;
    height: 18px;
    margin-inline-start: -2px;
    border-radius: 2px;
    background: var(--primary-text-color);
    box-shadow: 0 0 0 2px var(--card-background-color);
  }
  .scale span {
    position: absolute;
    top: 20px;
    transform: translateX(-50%);
    font-size: 12px;
    line-height: 14px;
    color: var(--secondary-text-color);
  }
  .indicator small { display: block; font-size: 13px; line-height: 1.4; color: var(--secondary-text-color); }
  .indicator:is(.good, .warning, .alert) .bar i { background: var(--fnc-tone); }
  /* The bar of an overdue filter is empty, so an outline shows the colour. */
  .indicator.alert .bar { box-shadow: inset 0 0 0 1.5px var(--fnc-tone); }
  /* Mixed with the colour of the text, so that it can be read in a light and in a dark theme. */
  .indicator:is(.good, .warning, .alert) :is(.row, small) {
    color: color-mix(in srgb, var(--fnc-tone) 50%, var(--primary-text-color));
  }
`;
