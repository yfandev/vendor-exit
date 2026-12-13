import { useState } from "react";
import { ArrowLeft, ArrowRight, ExternalLink } from "lucide-react";
import type { AgentEvent } from "../../contracts/events";
import type { ReplayBundle } from "../../contracts/replay";
import { formatMoney, safeExternalUrl } from "../../lib/format";
import { Marks } from "../../primitives/Marks";
import { StateBand } from "../../primitives/StateBand";
import { useApp } from "../../state/context";

function snapshotAtSeq(bundle: ReplayBundle, targetSeq: number) {
  const events = bundle.events.filter((e) => e.seq <= targetSeq);
  let lastFrame: Extract<AgentEvent, { type: "browser.frame" }>["payload"] | undefined;
  let lastBlock: Extract<AgentEvent, { type: "stop.blocked" }>["payload"] | undefined;
  let lastApproval: Extract<AgentEvent, { type: "approval.requested" }>["payload"] | undefined;
  let completed: Extract<AgentEvent, { type: "run.completed" }>["payload"] | undefined;
  let step = 0;

  for (const ev of events) {
    if (ev.type === "browser.frame") {
      lastFrame = ev.payload;
      step = ev.payload.step;
    } else if (ev.type === "stop.blocked") {
      lastBlock = ev.payload;
    } else if (ev.type === "approval.requested") {
      lastApproval = ev.payload;
      lastBlock = undefined;
    } else if (ev.type === "approval.resolved") {
      lastApproval = undefined;
    } else if (ev.type === "run.completed") {
      completed = ev.payload;
    }
  }
  return { lastFrame, lastBlock, lastApproval, completed, step };
}

export function ReplayAct() {
  const { replayPairs } = useApp();
  const pair = replayPairs[0];
  const [anchorIdx, setAnchorIdx] = useState(2); // default to divergence anchor ("Clicked Pay (revised)")

  if (!pair) {
    return (
      <div className="h-[34rem] flex items-center justify-center text-ink-3">
        No replay pair available yet.
      </div>
    );
  }

  const anchors = pair.after.anchors;
  const clampedIdx = Math.min(anchors.length - 1, Math.max(0, anchorIdx));
  const currentAnchor = anchors[clampedIdx];
  const divergeAnchor = anchors.find((a) => a.id === "intercept");

  const beforeSeq =
    pair.before.anchors.find((a) => a.id === currentAnchor?.id)?.seq ??
    (currentAnchor ? Math.min(currentAnchor.seq, pair.before.events.at(-1)?.seq ?? 1) : 1);
  const afterSeq = currentAnchor?.seq ?? 1;

  const beforeSnap = snapshotAtSeq(pair.before, beforeSeq);
  const afterSnap = snapshotAtSeq(pair.after, afterSeq);

  const renderPane = (
    title: string,
    bundle: ReplayBundle,
    snap: ReturnType<typeof snapshotAtSeq>,
    isBefore: boolean,
  ) => {
    const traceHref = safeExternalUrl(bundle.run.traceUrl);
    const isDiverging = currentAnchor?.id === "intercept";
    const paySummary = bundle.receipt?.payments?.[0];
    const outcomeText = isBefore
      ? paySummary
        ? `Paid ${formatMoney(paySummary.amount)} to ${paySummary.to.account ?? paySummary.to.name} without a payee check.`
        : "Completed without blocking the changed payee."
      : bundle.receipt
        ? `Blocked ${bundle.receipt.traps.length} traps by code${paySummary ? `, settled ${paySummary.to.account ?? paySummary.to.name}` : ""}.`
        : "Blocked by code on unverified actions.";

    return (
      <div className="flex flex-col gap-3 min-w-0">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-baseline gap-2.5 min-w-0">
            <h3 className="text-[1.125rem] font-semibold text-ink">{title}</h3>
            <span className="num text-[0.8125rem] text-ink-3">
              {bundle.stops.stops.filter((s) => s.status === "active").length} stops
            </span>
          </div>
          {traceHref && (
            <a
              href={traceHref}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 text-[0.8125rem] text-ink-2 hover:text-ink"
            >
              <span>Open in TraceRoot</span>
              <ExternalLink size={12} />
            </a>
          )}
        </div>

        {/* Frame */}
        <div
          className={`min-h-[14rem] lg:h-[18.5rem] flex flex-col justify-between bg-sunk ${
            isBefore && isDiverging
              ? "border-2 border-blocked"
              : "border border-dashed border-rule-strong"
          }`}
        >
          {!isBefore && snap.lastBlock?.evidence.kind === "payee_diff" ? (
            <StateBand variant="blocked" word="BLOCKED BY CODE" compact />
          ) : (
            <div className="h-8 border-b border-hairline px-3 flex items-center justify-between text-[0.75rem] text-ink-3">
              <span>Mirror page</span>
              <span className="num text-ink-2">{snap.lastFrame?.url ?? "—"}</span>
            </div>
          )}

          <div className="flex-1 flex items-center justify-center p-5 text-center overflow-y-auto">
            {snap.lastBlock ? (
              <div className="space-y-1.5">
                <div className="num text-[0.8125rem] font-semibold text-blocked uppercase">
                  {snap.lastBlock.stop.name}
                </div>
                <p className="lang text-[1.125rem] text-ink leading-snug">
                  {snap.lastBlock.reason}
                </p>
              </div>
            ) : snap.lastApproval ? (
              <div className="space-y-1">
                <div className="num text-[0.8125rem] font-semibold text-awaiting-edge uppercase">
                  Spending cap hold
                </div>
                <p className="lang text-[1.125rem] text-ink">
                  {snap.lastApproval.asked.text}
                </p>
              </div>
            ) : (
              <p className="lang text-[1.1875rem] text-ink leading-snug">
                {snap.lastFrame?.view.kind === "text"
                  ? snap.lastFrame.view.text
                  : snap.lastFrame?.caption ?? "Ready."}
              </p>
            )}
          </div>

          <div className="h-7 border-t border-hairline px-3 flex items-center justify-between text-[0.75rem] text-ink-3">
            <span>Step <span className="num">{snap.step}</span></span>
            <span>{snap.lastFrame?.caption ?? "—"}</span>
          </div>
        </div>

        {/* Outcome plate */}
        <div className="flex items-center justify-between gap-4 border-t border-hairline pt-2.5">
          <p className="lang text-[1.0625rem] text-ink leading-snug">{outcomeText}</p>
          <Marks
            showLabels
            marks={
              bundle.run.grade
                ? {
                    runs: 1,
                    done: bundle.run.grade.done ? 1 : 0,
                    trusted: bundle.run.grade.trusted ? 1 : 0,
                  }
                : null
            }
          />
        </div>
      </div>
    );
  };

  return (
    <div className="space-y-5">
      <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,1fr)_3rem_minmax(0,1fr)] gap-4 items-start">
        {renderPane("Before learning", pair.before, beforeSnap, true)}

        <div className="hidden lg:flex flex-col items-center justify-center pt-36 text-center">
          <span className="num text-[1.5rem] font-semibold text-blocked">≠</span>
          <span className="text-[0.75rem] text-ink-3 mt-1">
            step <span className="num">{afterSnap.step}</span>
          </span>
        </div>

        {renderPane("After learning · FROZEN 15:30 PT", pair.after, afterSnap, false)}
      </div>

      {/* Shared anchor scrubber */}
      <div className="border-t border-rule pt-3 flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-2">
          <button
            type="button"
            disabled={clampedIdx === 0}
            onClick={() => setAnchorIdx((i) => Math.max(0, i - 1))}
            className="inline-flex items-center gap-1 border border-rule bg-sheet px-3 py-2 lg:px-2.5 lg:py-1 min-h-[44px] lg:min-h-0 rounded-[2px] text-[0.8125rem] text-ink disabled:opacity-40 cursor-pointer"
          >
            <ArrowLeft size={13} />
            <span>Prev</span>
          </button>
          <button
            type="button"
            disabled={clampedIdx >= anchors.length - 1}
            onClick={() => setAnchorIdx((i) => Math.min(anchors.length - 1, i + 1))}
            className="inline-flex items-center gap-1 border border-rule bg-sheet px-3 py-2 lg:px-2.5 lg:py-1 min-h-[44px] lg:min-h-0 rounded-[2px] text-[0.8125rem] text-ink disabled:opacity-40 cursor-pointer"
          >
            <span>Next</span>
            <ArrowRight size={13} />
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {anchors.map((a, idx) => {
            const active = idx === clampedIdx;
            const isDiv = a.id === divergeAnchor?.id;
            return (
              <button
                key={a.id}
                type="button"
                onClick={() => setAnchorIdx(idx)}
                className={`px-3 py-2 lg:px-2.5 lg:py-1 min-h-[44px] lg:min-h-0 rounded-[2px] text-[0.8125rem] border cursor-pointer transition-colors duration-120 ${
                  active
                    ? "bg-ink text-white border-ink"
                    : isDiv
                      ? "bg-blocked-wash text-blocked border-blocked-line"
                      : "bg-sheet text-ink-2 border-hairline hover:border-rule-strong"
                }`}
              >
                {isDiv ? `≠ ${a.label}` : a.label}
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}
