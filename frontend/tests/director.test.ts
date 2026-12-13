import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { AgentEvent } from "../src/contracts/events";
import { Director } from "../src/data/director";
import { mirrorSource } from "../src/data/mirror/mirrorSource";
import type { AppAction } from "../src/state/reducer";

describe("Director beat pacing and metadata bypass", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.stubGlobal("window", globalThis);
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it("dispatches learning and eval metadata immediately without stalling behind holds or post-approval tail", async () => {
    const dispatched: AppAction[] = [];
    const director = new Director({ onDispatch: (a) => dispatched.push(a) });

    const { runId } = await mirrorSource.startRun(
      "End our contract with Hatchwork and pay what we owe.",
    );
    const stream: AgentEvent[] = [];
    mirrorSource.subscribe(
      runId,
      (ev) => {
        stream.push(ev);
        director.enqueue(ev);
      },
      () => {},
    );

    const metadataCount = stream.filter(
      (e) => e.type === "learning.stop_proposed" || e.type === "eval.score_updated",
    ).length;
    expect(metadataCount).toBeGreaterThan(20);

    // Metadata events must already be dispatched immediately even while initial frames pump
    const immediateMeta = dispatched.filter(
      (a) =>
        a.type === "EVENT" &&
        (a.event.type === "learning.stop_proposed" || a.event.type === "eval.score_updated"),
    );
    expect(immediateMeta).toHaveLength(metadataCount);

    // Advance until intercept hold
    await vi.advanceTimersByTimeAsync(2000);
    expect(
      dispatched.some(
        (a) => a.type === "EVENT" && a.event.type === "stop.blocked" && a.event.payload.evidence.kind === "payee_diff",
      ),
    ).toBe(true);

    // Release intercept and advance to approval hold
    director.releaseHold();
    await vi.advanceTimersByTimeAsync(2000);
    const req = stream.find((e) => e.type === "approval.requested");
    if (!req || req.type !== "approval.requested") throw new Error("missing approval.requested");
    expect(dispatched.some((a) => a.type === "EVENT" && a.event.type === "approval.requested")).toBe(true);

    // Approve and measure elapsed fake time to completion (< 7500ms)
    director.releaseApproval();
    await mirrorSource.approve(runId, req.payload.approvalId, "approve", "presenter", "yes");
    await vi.advanceTimersByTimeAsync(7500);

    const completed = dispatched.some((a) => a.type === "EVENT" && a.event.type === "run.completed");
    expect(completed).toBe(true);
    director.dispose();
  });
});
