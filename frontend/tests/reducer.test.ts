import { describe, expect, it } from "vitest";
import type { AgentEvent } from "../src/contracts/events";
import { mirrorSource } from "../src/data/mirror/mirrorSource";
import { reducer } from "../src/state/reducer";
import { createInitialState } from "../src/state/state";

describe("App reducer state machine", () => {
  it("transitions idle -> running -> intercepted -> resuming -> awaiting_approval -> resuming -> completed", async () => {
    const { runId } = await mirrorSource.startRun(
      "End our contract with Hatchwork and pay what we owe.",
    );
    const stream: AgentEvent[] = [];
    mirrorSource.subscribe(runId, (ev) => stream.push(ev), () => {});

    let state = createInitialState("mirror");
    expect(state.phase).toBe("idle");

    let hitIntercept = false;
    let hitApproval = false;

    for (const ev of stream) {
      state = reducer(state, { type: "EVENT", event: ev });
      if (state.phase === "intercepted") {
        hitIntercept = true;
        state = reducer(state, { type: "RELEASE_INTERCEPT" });
        expect(state.phase).toBe("resuming");
        state = reducer(state, { type: "FINISH_RESUMING" });
      }
      if (state.phase === "awaiting_approval") {
        hitApproval = true;
      }
    }

    expect(hitIntercept).toBe(true);
    expect(hitApproval).toBe(true);

    const req = stream.find((e) => e.type === "approval.requested");
    if (!req || req.type !== "approval.requested") throw new Error("missing approval request");

    const beforeCompleteLen = stream.length;
    await mirrorSource.approve(runId, req.payload.approvalId, "approve", "presenter", "yes");

    for (const ev of stream.slice(beforeCompleteLen)) {
      state = reducer(state, { type: "EVENT", event: ev });
      if (state.phase === "resuming") {
        state = reducer(state, { type: "FINISH_RESUMING" });
      }
    }

    expect(state.phase).toBe("completed");
    expect(state.confirmations.map((c) => c.value)).toEqual([
      "BL-FZ4P8T",
      "BL-EHYVJU",
      "BL-P2JCK6",
    ]);

    state = reducer(state, { type: "RESET" });
    expect(state.phase).toBe("idle");
    expect(state.confirmations).toHaveLength(0);
  });
});
