import type { AgentEvent } from "../contracts/events";
import type { AppAction } from "../state/reducer";

export interface DirectorOptions {
  autoAdvance?: boolean;
  still?: boolean;
  onDispatch: (action: AppAction) => void;
}

export class Director {
  private queue: AgentEvent[] = [];
  private held = false;
  private timer: number | null = null;
  private lagTimer: number | null = null;
  private holdEnteredAt = 0;
  private autoAdvance: boolean;
  private still: boolean;
  private onDispatch: (action: AppAction) => void;

  constructor(opts: DirectorOptions) {
    this.autoAdvance = Boolean(opts.autoAdvance);
    this.still = Boolean(opts.still);
    this.onDispatch = opts.onDispatch;
  }

  public setStill(still: boolean) {
    this.still = still;
  }

  public reset() {
    this.clearTimers();
    this.queue = [];
    this.held = false;
    this.holdEnteredAt = 0;
    this.onDispatch({ type: "SET_LAG", lagSeconds: 0 });
  }

  public enqueue(event: AgentEvent) {
    // Metadata updates (Lab learning proposals & Bench scores) populate View B immediately
    // without blocking or adding artificial delay behind Live stage holds.
    if (event.type === "learning.stop_proposed" || event.type === "eval.score_updated") {
      this.onDispatch({ type: "EVENT", event });
      return;
    }
    if (this.still) {
      this.onDispatch({ type: "EVENT", event });
      return;
    }
    this.queue.push(event);
    if (!this.held && this.timer === null) {
      this.pump();
    } else if (this.held) {
      this.updateLag();
    }
  }

  public releaseHold() {
    if (!this.held) return;
    this.held = false;
    this.holdEnteredAt = 0;
    this.clearTimers();
    this.onDispatch({ type: "RELEASE_INTERCEPT" });
    this.scheduleNext(120);
  }

  public releaseApproval() {
    if (!this.held) return;
    this.held = false;
    this.holdEnteredAt = 0;
    this.clearTimers();
    this.scheduleNext(60);
  }

  public dispose() {
    this.clearTimers();
  }

  private clearTimers() {
    if (this.timer !== null) {
      window.clearTimeout(this.timer);
      this.timer = null;
    }
    if (this.lagTimer !== null) {
      window.clearInterval(this.lagTimer);
      this.lagTimer = null;
    }
  }

  private updateLag() {
    if (!this.holdEnteredAt || this.queue.length === 0) {
      this.onDispatch({ type: "SET_LAG", lagSeconds: 0 });
      return;
    }
    const oldest = Date.parse(this.queue[0].ts);
    const sec = Number.isNaN(oldest)
      ? Math.floor((Date.now() - this.holdEnteredAt) / 1000)
      : Math.max(0, Math.floor((Date.now() - this.holdEnteredAt) / 1000));
    this.onDispatch({ type: "SET_LAG", lagSeconds: sec >= 2 ? sec : 0 });
  }

  private scheduleNext(delayMs: number) {
    this.clearTimers();
    this.timer = window.setTimeout(() => {
      this.timer = null;
      this.pump();
    }, delayMs);
  }

  private pump() {
    if (this.held || this.queue.length === 0) {
      this.updateLag();
      return;
    }
    const next = this.queue.shift()!;
    // Collapse consecutive browser.frame events when draining after a hold
    if (next.type === "browser.frame") {
      while (this.queue.length > 0 && this.queue[0].type === "browser.frame") {
        const newer = this.queue.shift()!;
        this.onDispatch({ type: "EVENT", event: newer });
        this.scheduleNext(120);
        return;
      }
    }

    this.onDispatch({ type: "EVENT", event: next });

    if (next.type === "stop.blocked" && next.payload.evidence.kind === "payee_diff") {
      this.held = true;
      this.holdEnteredAt = Date.now();
      this.lagTimer = window.setInterval(() => this.updateLag(), 1000);
      if (this.autoAdvance) {
        this.timer = window.setTimeout(() => this.releaseHold(), 6000);
      }
      return;
    }

    if (next.type === "approval.requested") {
      this.held = true;
      this.holdEnteredAt = Date.now();
      this.lagTimer = window.setInterval(() => this.updateLag(), 1000);
      return;
    }

    if (next.type === "approval.resolved") {
      const wait = next.payload.decision === "approved" ? 750 : 1000;
      this.held = true;
      this.timer = window.setTimeout(() => {
        this.held = false;
        this.onDispatch({ type: "FINISH_RESUMING" });
        this.pump();
      }, wait);
      return;
    }

    if (next.type === "stop.blocked") {
      this.timer = window.setTimeout(() => {
        this.onDispatch({ type: "CLEAR_LANE_BLOCK" });
        this.pump();
      }, 950);
      return;
    }

    if (next.type === "confirmation.captured") {
      this.scheduleNext(400);
      return;
    }

    if (next.type === "action.proposed" && next.payload.gate?.verdict === "allow") {
      const checksCount = next.payload.gate.checks.length;
      this.scheduleNext(checksCount * 60 + 250);
      return;
    }

    if (next.type === "browser.frame") {
      this.scheduleNext(320);
      return;
    }

    this.scheduleNext(180);
  }
}
