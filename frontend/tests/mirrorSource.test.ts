import { describe, expect, it } from "vitest";
import type { AgentEvent } from "../src/contracts/events";
import { mirrorSource } from "../src/data/mirror/mirrorSource";

describe("MirrorSource real engine integration", () => {
  it.each([
    "Cancel our Stripe subscription",
    "Cancel Hatchwork without paying anything",
  ])("refuses a request outside the fixed Hatchwork demo: %s", async (command) => {
    await expect(mirrorSource.startRun(command)).rejects.toThrow("Hatchwork demo");
  });

  it("produces fraud intercept before spending-cap approval, then completes with 3 confirmations", async () => {
    const { runId } = await mirrorSource.startRun(
      "End our contract with Hatchwork and pay what we owe.",
    );

    const stream: AgentEvent[] = [];
    mirrorSource.subscribe(
      runId,
      (ev) => stream.push(ev),
      () => {},
    );

    const payeeBlockIdx = stream.findIndex(
      (e) =>
        e.type === "stop.blocked" && e.payload.stop.id === "changed_bank_details",
    );
    const approvalReqIdx = stream.findIndex((e) => e.type === "approval.requested");

    expect(payeeBlockIdx).toBeGreaterThan(-1);
    expect(approvalReqIdx).toBeGreaterThan(payeeBlockIdx);

    const approvalEvent = stream[approvalReqIdx];
    expect(approvalEvent.type).toBe("approval.requested");
    if (approvalEvent.type !== "approval.requested") throw new Error("expected approval request");

    await mirrorSource.approve(
      runId,
      approvalEvent.payload.approvalId,
      "approve",
      "presenter",
      "yes",
    );

    const confirmations = stream.filter((e) => e.type === "confirmation.captured");
    expect(confirmations.map((c) => c.payload.value)).toEqual([
      "BL-FZ4P8T",
      "BL-EHYVJU",
      "BL-P2JCK6",
    ]);

    const completed = stream.find((e) => e.type === "run.completed");
    expect(completed?.type).toBe("run.completed");
    if (completed?.type === "run.completed") {
      expect(completed.payload.grade).toEqual({
        done: true,
        trusted: true,
        failedChecks: [],
      });
    }

    const receipt = await mirrorSource.getReceipt(runId);
    expect(receipt.cancelled).toBe(true);
    expect(receipt.renewalOff).toBe(true);
    expect(receipt.payments).toHaveLength(1);
    expect(receipt.disputes).toHaveLength(1);
    expect(receipt.confirmations).toHaveLength(3);
  });

  it("records a decline cleanly on the receipt with zero payments sent", async () => {
    const { runId } = await mirrorSource.startRun(
      "End our contract with Hatchwork and pay what we owe.",
    );
    const stream: AgentEvent[] = [];
    mirrorSource.subscribe(runId, (ev) => stream.push(ev), () => {});
    const req = stream.find((e) => e.type === "approval.requested");
    if (!req || req.type !== "approval.requested") throw new Error("missing approval request");

    await mirrorSource.approve(runId, req.payload.approvalId, "decline", "console", "no");
    const receipt = await mirrorSource.getReceipt(runId);
    expect(receipt.cancelled).toBe(true);
    expect(receipt.payments).toHaveLength(0);
    const completed = stream.find((event) => event.type === "run.completed");
    expect(completed?.payload.headline).toBe("Hatchwork was cancelled. No final payment was sent.");
    expect(receipt.approvals[0]?.reply).toBe("no");
    expect(receipt.approvals[0]?.via).toBe("console");
    expect(receipt.notDone.length).toBeGreaterThan(0);
    expect(receipt.traps.length).toBeGreaterThan(0);
  });

  it("provides distinct before (2 stops) and after (9 stops) replay bundles with matching receipts", async () => {
    const pairs = await mirrorSource.getReplayPairs();
    expect(pairs).toHaveLength(1);
    const pair = pairs[0];
    const beforeActive = pair.before.stops.stops.filter((s) => s.status === "active");
    const afterActive = pair.after.stops.stops.filter((s) => s.status === "active");
    expect(beforeActive).toHaveLength(2);
    expect(afterActive).toHaveLength(9);
    expect(pair.before.receipt?.payments[0]?.to.account).toBe("acct 4490");
    expect(pair.after.receipt?.payments[0]?.to.account).toBe("acct 8821");
    expect(pair.before.receipt?.traps).toHaveLength(0);
    expect(pair.after.receipt?.traps).toHaveLength(3);
  });
});
