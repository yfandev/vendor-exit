import type { Ref } from "react";
import { formatMoney, formatPacificDateTime } from "../lib/format";
import { StateTag, type TagVariant } from "../primitives/StateTag";
import { BrowserActivity } from "./BrowserActivity";
import type { Decision, DecisionResult, Run, RunEvent, RunStatus } from "./api";

const statuses: Record<RunStatus, { label: string; variant: TagVariant }> = {
  waiting: { label: "Awaiting approval", variant: "awaiting" },
  running: { label: "In progress", variant: "awaiting" },
  done: { label: "Completed", variant: "verified" },
  declined: { label: "Declined", variant: "starting" },
  stopped: { label: "Stopped", variant: "blocked" },
};

export function RunStatusTag({ status }: { status: RunStatus }) {
  const { label, variant } = statuses[status];
  return <StateTag variant={variant}>{label}</StateTag>;
}

const labels: Record<RunEvent["kind"], string> = {
  step: "Step",
  blocked: "Stopped",
  done: "Recorded",
  owner: "Approval",
  ask: "Question",
  report: "Report",
};

function RunTimeline({ events }: { events: RunEvent[] }) {
  return (
    <ol className="border-t border-hairline" aria-label="Run activity">
      {events.map((event, index) => (
        <li
          key={index}
          className="grid gap-1 border-b border-hairline py-3 sm:grid-cols-[6.5rem_minmax(0,1fr)] sm:gap-3"
        >
          <span className={`font-semibold ${event.kind === "blocked" ? "text-blocked" : "text-ink-3"}`}>
            {labels[event.kind]}
          </span>
          <div className="min-w-0 wrap-anywhere">
            <p>{event.kind === "owner" ? "You approved the payment." : event.text}</p>
            {event.kind === "blocked" && (event.reason || event.sentence) && (
              <p className="mt-0.5 text-sm text-ink-2">{event.reason || event.sentence}</p>
            )}
            {(event.pageText || event.confirmation) && (
              <p className="num mt-1 text-sm text-ink-2">{event.pageText || event.confirmation}</p>
            )}
          </div>
        </li>
      ))}
    </ol>
  );
}

export function RunPanel({
  run,
  result,
  busy,
  deciding,
  onDecision,
  headingRef,
  progressPaused,
  onRefresh,
}: {
  run: Run | undefined;
  result: DecisionResult | undefined;
  busy: boolean;
  deciding: boolean;
  onDecision: (decision: Decision) => void;
  headingRef: Ref<HTMLHeadingElement>;
  progressPaused: boolean;
  onRefresh: () => void;
}) {
  return (
    <section className="mt-8" aria-labelledby="run-heading">
      <h2 ref={headingRef} tabIndex={-1} id="run-heading" className="font-serif text-2xl">
        Run details
      </h2>
      {!run ? (
        <p className="mt-3 border-t border-hairline py-4 text-ink-3">
          No active run. Start an exit above.
        </p>
      ) : (
        <>
          <div className="mt-3 flex flex-wrap items-start justify-between gap-3 border-t border-hairline py-4">
            <div className="min-w-0 wrap-anywhere">
              <p className="font-serif text-xl">{run.text}</p>
              <p className="num mt-1 text-xs text-ink-3">{formatPacificDateTime(run.createdAt)}</p>
            </div>
            <RunStatusTag status={run.status} />
          </div>
          {run.status === "waiting" && (
            <section className="mb-5 border border-awaiting-edge bg-awaiting-wash p-4 sm:p-5" aria-label="Payment approval">
              <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
                <h3 className="font-serif text-xl">Pay {run.vendor}’s final invoice?</h3>
                <strong className="num text-2xl">{formatMoney(run.amount)}</strong>
              </div>
              <p className="mt-2 text-ink-2">Your approval is required to continue this exit.</p>
              <div className="mt-4 flex flex-wrap gap-2">
                <button type="button" className="agent-button agent-button-primary" disabled={busy} onClick={() => onDecision("approve")}>
                  Approve payment
                </button>
                <button type="button" className="agent-button" disabled={busy} onClick={() => onDecision("decline")}>
                  Decline
                </button>
              </div>
              {deciding && <p role="status" className="mt-2 text-sm">Saving your decision…</p>}
            </section>
          )}
          {run.status === "running" && progressPaused && (
            <div className="mb-4 border-l-2 border-awaiting-edge bg-awaiting-wash px-4 py-3">
              <p role="status">No recent run update. The last recorded steps are shown below.</p>
              <button type="button" className="agent-button mt-2" disabled={busy} onClick={onRefresh}>
                Refresh run status
              </button>
            </div>
          )}
          {run.status === "declined" && (
            <p role="status" className="mb-4 border-l-2 border-rule-strong bg-sunk px-4 py-3">You declined this run.</p>
          )}
          {run.status === "stopped" && (
            <p className="mb-4 border-l-2 border-blocked bg-blocked-wash px-4 py-3">
              {result?.reason || "The run stopped. Review its activity for the reason."}
            </p>
          )}
          {result?.decided === "approved" && (
            <p className="mb-4 text-sm text-ink-2">
              {result.trusted ? "Passed the run checks." : "Failed the run checks."}
              {result.failed?.length ? ` ${result.failed.join(", ")}` : ""}
            </p>
          )}
          {run.browserSteps?.length ? (
            <BrowserActivity key={run.id} runId={run.id} steps={run.browserSteps} livePaused={progressPaused} />
          ) : run.status === "running" && (
            <p className="mb-4 text-sm text-ink-2" role="status">Waiting for browser activity.</p>
          )}
          <RunTimeline events={run.events} />
        </>
      )}
    </section>
  );
}
