import { cancelInBrowser, disputeInBrowser, payInBrowser, runOnMachine } from "./stack.mjs";
import { openSandbox, releasePortal, takePortal } from "./vendor.mjs";

// Three Notte steps of up to 15 minutes each, plus the machine.
const PORTAL_HOLD_MS = 50 * 60 * 1000;

export function readRun(row) {
  const events = JSON.parse(row.events);
  return {
    id: row.id,
    text: row.text,
    vendor: row.vendor,
    status: row.status,
    amount: row.amount,
    createdAt: row.created_at,
    decidedAt: row.decided_at,
    lastProgressAt: events.at(-1)?.progressAt,
    events: events.filter((event) => event.kind !== "browser"),
    browserSteps: events.filter((event) => event.kind === "browser").map((event) => ({
      step: event.step,
      status: event.status,
      hasSession: Boolean(event.sessionId),
    })),
  };
}

export async function executeApprovedExit(env, run, events, stopIds, origin) {
  async function save() {
    events.at(-1).progressAt = new Date().toISOString();
    await env.DB.prepare("UPDATE runs SET events = ? WHERE id = ? AND sub = ?")
      .bind(JSON.stringify(events), run.id, run.sub).run();
  }

  async function finish(status) {
    const decidedAt = new Date().toISOString();
    const savedEvents = JSON.stringify(events);
    await env.DB.prepare("UPDATE runs SET status = ?, events = ?, decided_at = ? WHERE id = ? AND sub = ?")
      .bind(status, savedEvents, decidedAt, run.id, run.sub).run();
    return readRun({ ...run, status, events: savedEvents, decided_at: decidedAt });
  }

  async function stop(text, reason) {
    events.push({ kind: "blocked", text, sentence: reason });
    return { run: await finish("stopped"), decided: "stopped", reason };
  }

  async function browserStep(step, perform, text, confirmationLabel = "Confirmation") {
    const activity = { kind: "browser", step, status: "starting" };
    events.push(activity);
    await save();
    const result = await perform(async (sessionId) => {
      if (activity.sessionId === sessionId) return;
      activity.sessionId = sessionId;
      activity.status = "watching";
      await save();
    });
    activity.status = "closed";
    if (result.sessionId) activity.sessionId = result.sessionId;
    if (result.ok) {
      events.push({
        kind: "done",
        text,
        pageText: `${confirmationLabel} ${result.confirmation}.`,
        confirmation: result.confirmation,
      });
    }
    await save();
    return result;
  }

  // The portal shows the newest test subscription, so this exit holds the
  // portal from the payment to the end. Nothing is paid while another run has it.
  const held = await takePortal(env.DB, run.id, PORTAL_HOLD_MS).catch(() => false);
  if (!held) {
    return await stop("Pay Hatchwork in the browser",
      "Another run is using the Hatchwork portal right now. Nothing was paid or cancelled. Try again in a minute.");
  }
  try {
    return await steps();
  } finally {
    await releasePortal(env.DB, run.id).catch(() => {});
  }

  async function steps() {
  try {
    const payment = await browserStep("pay", (onSession) => payInBrowser(env, run.amount, fetch, onSession),
      `Pay ${run.amount.toFixed(2)} to Hatchwork in a real browser`);
    if (!payment.ok) return await stop("Pay Hatchwork in the browser", payment.refused);

    // A fresh subscription, so this run cancels an active one.
    await openSandbox(env.DB);
    const cancellation = await browserStep("cancel", (onSession) => cancelInBrowser(env, fetch, onSession),
      "Cancel the retainer and read the page");
    if (!cancellation.ok) return await stop("Cancel the Hatchwork retainer in the browser", cancellation.refused);

    const dispute = await browserStep("dispute",
      (onSession) => disputeInBrowser(env, cancellation.confirmation, fetch, onSession),
      "File the dispute with the cancellation proof attached", "Case");
    if (!dispute.ok) return await stop("File the dispute in the browser", dispute.refused);

    events.push({ kind: "step", text: "Running the agent in Smol Machines" });
    await save();
    const machine = await runOnMachine(env, { stopIds, origin });
    if (!machine.ok) return await stop("Finish the exit on the machine", machine.reason);

    events.push(
      { kind: "step", text: `Ran on Smol machine ${machine.machine}` },
      { kind: "report", text: machine.result.report.text },
    );
    return {
      run: await finish("done"),
      decided: "approved",
      trusted: machine.result.trusted,
      failed: machine.result.failed || [],
      report: machine.result.report,
      confirmation: payment.confirmation,
      cancellation: cancellation.confirmation,
      dispute: dispute.confirmation,
      machine: machine.machine,
    };
  } catch {
    const lastBrowser = events.findLast((event) => event.kind === "browser");
    if (lastBrowser) lastBrowser.status = "closed";
    return stop("Finish the exit", "The run was interrupted. Review the recorded steps before trying again.");
  }
  }
}
