import { same, type Setting, type Value } from "./settings.ts";

/** Several quick taps are one change. */
export const SEND_MS = 1_000;
/** The integration polls the unit every minute; two missed polls mean that the change did not work. */
export const CONFIRM_MS = 130_000;

interface Draft {
  value: Value;
  label: string;
  /** Sent to the unit and accepted by Home Assistant. */
  accepted: boolean;
  timer?: ReturnType<typeof setTimeout>;
}

interface Host {
  /** The setting as it is now, or nothing when the unit does not have it any more. */
  find(id: string): Setting | undefined;
  save(setting: Setting, value: Value): Promise<unknown>;
  changed(): void;
  /** Without an error the unit has not confirmed the change. */
  failed(label: string, error?: unknown): void;
}

/** The values that the user has chosen, until the unit reports them. */
export class Drafts {
  private readonly drafts = new Map<string, Draft>();
  /** A value was sent, so the one that Home Assistant shows may be out of date. */
  private readonly sent = new Set<string>();

  private readonly host: Host;

  constructor(host: Host) {
    this.host = host;
  }

  value({ id, control }: Setting): Value {
    return this.drafts.get(id)?.value ?? control.value;
  }

  waiting(id: string): boolean {
    return this.drafts.has(id);
  }

  set(setting: Setting, value: Value, delay = SEND_MS): void {
    const { id, label } = setting;
    clearTimeout(this.drafts.get(id)?.timer);
    if (!this.sent.has(id) && same(setting, value)) {
      this.drafts.delete(id);
    } else {
      const draft: Draft = { value, label, accepted: false };
      draft.timer = setTimeout(() => void this.send(id, draft), delay);
      this.drafts.set(id, draft);
    }
    this.host.changed();
  }

  /** Forgets the values that the unit has confirmed. */
  settle(): void {
    for (const [id, draft] of this.drafts) {
      if (!draft.accepted) continue;
      const setting = this.host.find(id);
      if (!setting || same(setting, draft.value)) this.forget(id, draft);
    }
  }

  private async send(id: string, draft: Draft): Promise<void> {
    const setting = this.host.find(id);
    if (!setting) return this.fail(id, draft);
    this.sent.add(id);
    try {
      await this.host.save(setting, draft.value);
    } catch (error) {
      return this.fail(id, draft, error);
    }
    // The user may have chosen another value in the meantime.
    if (this.drafts.get(id) !== draft) return;
    draft.accepted = true;
    draft.timer = setTimeout(() => this.fail(id, draft), CONFIRM_MS);
    this.settle();
    this.host.changed();
  }

  private fail(id: string, draft: Draft, error?: unknown): void {
    if (this.drafts.get(id) !== draft) return;
    this.forget(id, draft);
    this.host.failed(draft.label, error);
    this.host.changed();
  }

  private forget(id: string, draft: Draft): void {
    clearTimeout(draft.timer);
    this.drafts.delete(id);
    this.sent.delete(id);
  }
}
