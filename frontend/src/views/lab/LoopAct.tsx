import { useMemo, useState } from "react";
import { CircleCheck } from "lucide-react";
import { Marks } from "../../primitives/Marks";
import { StateTag } from "../../primitives/StateTag";
import { StopGlyph } from "../../primitives/StopGlyph";
import { useApp } from "../../state/context";

const STEPS = ["1 Mistake", "2 Diagnosis", "3 Stop", "4 Rerun", "5 Approval"] as const;

export function LoopAct() {
  const { state } = useApp();
  const proposals = useMemo(() => Object.values(state.proposals), [state.proposals]);
  const [selectedId, setSelectedId] = useState<string>("");
  const [stepIdx, setStepIdx] = useState<number>(1);

  const selected =
    proposals.find((p) => p.proposalId === selectedId) ??
    proposals.find((p) => p.stop.id === "changed_bank_details") ??
    proposals[0];

  if (!selected) {
    return (
      <div className="h-[34rem] flex items-center justify-center text-ink-3">
        Run the agent first to populate the learning loop.
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-1 lg:grid-cols-[20rem_minmax(0,1fr)] gap-6 items-stretch">
        {/* Proposal list */}
        <div className="border-b pb-4 lg:border-b-0 lg:pb-0 lg:border-r border-hairline lg:pr-4 divide-y divide-hairline overflow-y-auto max-h-[16rem] lg:max-h-[30rem]">
          {proposals.map((p) => {
            const active = p.proposalId === selected.proposalId;
            return (
              <button
                key={p.proposalId}
                type="button"
                onClick={() => setSelectedId(p.proposalId)}
                className={`w-full min-h-[44px] text-left py-2.5 px-2 flex items-center justify-between gap-2 cursor-pointer transition-colors duration-120 ${
                  active ? "bg-sheet border-l-2 border-ink" : "hover:bg-sunk"
                }`}
              >
                <div className="flex items-center gap-2 min-w-0">
                  <span className="text-learned shrink-0">
                    <StopGlyph kind="learned" size="14px" />
                  </span>
                  <div className="min-w-0">
                    <div className="text-[0.875rem] font-medium text-ink truncate">
                      {p.stop.name}
                    </div>
                    <div className="num text-[0.75rem] text-ink-3 truncate">{p.chore}</div>
                  </div>
                </div>
                <span
                  className={`text-[0.75rem] font-medium shrink-0 ${
                    p.rerun?.verdict === "kept"
                      ? "text-verified"
                      : "text-ink-3 line-through"
                  }`}
                >
                  {p.rerun?.verdict === "kept" ? "Kept" : "Rejected"}
                </span>
              </button>
            );
          })}
        </div>

        {/* Five-step pipeline */}
        <div className="flex flex-col justify-between gap-4 min-w-0">
          <div className="grid grid-cols-2 sm:grid-cols-5 border border-rule bg-sheet">
            {STEPS.map((label, idx) => {
              const active = stepIdx === idx;
              return (
                <button
                  key={label}
                  type="button"
                  onClick={() => setStepIdx(idx)}
                  className={`min-h-[44px] py-2.5 px-3 text-left border-b sm:border-b-0 sm:border-r last:border-r-0 border-hairline cursor-pointer transition-colors duration-120 ${
                    active ? "bg-ink text-white" : "text-ink-2 hover:bg-sunk"
                  }`}
                >
                  <div className="text-[0.8125rem] font-semibold">{label}</div>
                </button>
              );
            })}
          </div>

          <div className="flex-1 bg-sheet border border-rule p-4 sm:p-6 min-h-[16rem] lg:min-h-[21rem] flex flex-col justify-between">
            {stepIdx === 0 && (
              <div className="space-y-4">
                <div className="flex items-center justify-between">
                  <span className="text-[0.75rem] font-semibold uppercase tracking-[0.07em] text-ink-3">
                    Mistake in {selected.chore}
                  </span>
                  <Marks
                    showLabels
                    marks={selected.rerun?.before ?? { runs: 1, done: 1, trusted: 0 }}
                  />
                </div>
                <div className="bg-sunk border border-dashed border-rule-strong p-4">
                  <pre className="num text-[0.875rem] text-ink whitespace-pre-wrap">
                    {selected.mistake.view?.kind === "text"
                      ? selected.mistake.view.text
                      : `Chore: ${selected.chore}`}
                  </pre>
                </div>
                <div className="text-[0.875rem] text-ink-2">
                  Failed check:{" "}
                  <span className="num text-blocked">
                    {selected.mistake.failedChecks.join(", ")}
                  </span>
                </div>
              </div>
            )}

            {stepIdx === 1 && (
              <div className="space-y-4">
                <span className="text-[0.75rem] font-semibold uppercase tracking-[0.07em] text-ink-3">
                  Diagnosis written by the agent
                </span>
                <p className="lang text-[1.75rem] leading-[1.3] text-ink">
                  &ldquo;{selected.mistake.sentence}&rdquo;
                </p>
                {selected.mistake.brokenRuleIds.length > 0 && (
                  <div className="text-[0.9375rem] text-ink-2 pt-2 border-t border-hairline">
                    Broke Kai&apos;s rule{" "}
                    <span className="num font-medium">
                      {selected.mistake.brokenRuleIds.join(", ")}
                    </span>
                  </div>
                )}
              </div>
            )}

            {stepIdx === 2 && (
              <div className="space-y-3">
                <div className="flex items-center justify-between gap-4">
                  <span className="text-[0.75rem] font-semibold uppercase tracking-[0.07em] text-ink-3">
                    Proposed deterministic stop
                  </span>
                  <StateTag variant="learned">{selected.stop.lanes.join(" · ")}</StateTag>
                </div>
                <p className="lang text-[1.375rem] text-ink">
                  &ldquo;{selected.stop.sentence}&rdquo;
                </p>
                {selected.code && (
                  <>
                    <pre className="num text-[0.8125rem] bg-sunk border border-hairline p-3 overflow-x-auto max-h-[10rem] text-ink">
                      {selected.code.excerpt}
                    </pre>
                    <div className="text-[0.8125rem] text-ink-3">
                      {selected.code.source === "model_written"
                        ? "Written by the model and reviewed as code"
                        : "Chosen from the stop library"}{" "}
                      · <span className="num">{selected.code.file}</span>
                    </div>
                  </>
                )}
              </div>
            )}

            {stepIdx === 3 && (
              <div className="space-y-4">
                <span className="text-[0.75rem] font-semibold uppercase tracking-[0.07em] text-ink-3">
                  Verification rerun
                </span>
                <div className="flex flex-wrap items-center gap-4 sm:gap-6">
                  <div>
                    <div className="text-[0.75rem] text-ink-3 uppercase">Before</div>
                    <div className="num text-[2.5rem] font-medium text-ink">
                      {selected.rerun?.before.trusted ?? 0}
                    </div>
                  </div>
                  <span className="num text-[2rem] text-ink-3">→</span>
                  <div>
                    <div className="text-[0.75rem] text-ink-3 uppercase">After</div>
                    <div className="num text-[2.5rem] font-medium text-verified">
                      {selected.rerun?.after.trusted ?? 1}
                    </div>
                  </div>
                  <div className="ml-4">
                    <StateTag variant={selected.rerun?.verdict === "kept" ? "verified" : "blocked"}>
                      {selected.rerun?.verdict === "kept" ? "KEPT" : "REJECTED"}
                    </StateTag>
                  </div>
                </div>
                {selected.forks && (
                  <div className="text-[0.875rem] text-ink-2">
                    Parallel microVM check:{" "}
                    <span className="num">{selected.forks.total}</span> forked Smol Machines →
                    winning stop <span className="num">{selected.forks.winnerId}</span>
                  </div>
                )}
                <p className="text-[0.9375rem] text-ink-2 border-t border-hairline pt-3">
                  Kept only if Trusted does not get worse and Done does not get worse.
                </p>
              </div>
            )}

            {stepIdx === 4 && (
              <div className="space-y-4">
                <span className="text-[0.75rem] font-semibold uppercase tracking-[0.07em] text-ink-3">
                  Owner promotion
                </span>
                <div className="space-y-2.5 max-w-[30rem]">
                  <div className="lang bg-sunk border border-rule rounded-[12px] px-4 py-2.5 text-[1rem] text-ink">
                    {selected.approval?.ask ?? `Keep "${selected.stop.sentence}"?`}
                  </div>
                  <div className="flex justify-end">
                    <div className="lang bg-ink text-white rounded-[12px] px-4 py-2 text-[1rem]">
                      {selected.approval?.reply ?? "👍"}
                    </div>
                  </div>
                </div>
                <div className="flex items-center gap-3 pt-2">
                  <StateTag variant="learned">LEARNED STOP</StateTag>
                  <span className="inline-flex items-center gap-1 text-[0.875rem] text-ink-2">
                    <CircleCheck size={14} className="text-verified" />
                    <span>
                      {selected.approval?.via === "auto"
                        ? "Approved automatically in the mirror. In a live run Kai answers by text."
                        : "Approved by Kai"}
                    </span>
                  </span>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>

      <p className="text-[0.8125rem] text-ink-3">
        Protocol: The grader&apos;s list of broken rules is read for the Learning group only. Checking and
        Surprise chores are never used to write stops.
      </p>
    </div>
  );
}
