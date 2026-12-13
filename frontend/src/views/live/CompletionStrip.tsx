import { Evidence } from "../../primitives/Evidence";
import { Marks } from "../../primitives/Marks";
import { useApp } from "../../state/context";

export function CompletionStrip() {
  const { state, setTab, setActiveConfirmation } = useApp();
  const completed = state.completed;
  if (!completed) return null;

  const payConf = state.confirmations.find((c) => c.kind === "payment");
  const cancelConf = state.confirmations.find((c) => c.kind === "cancellation");
  const disputeConf = state.confirmations.find((c) => c.kind === "dispute");

  return (
    <div className="min-h-[6rem] h-auto lg:h-[6rem] border-t-2 border-ink pt-3 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 shrink-0">
      <div className="space-y-1 min-w-0">
        <div className="flex flex-wrap items-center gap-3 sm:gap-4">
          <h2 className="lang text-[1.5rem] sm:text-[1.75rem] leading-none font-medium text-ink" data-tier="20">
            {completed.headline}
          </h2>
          {completed.grade && (
            <Marks
              showLabels
              marks={{
                runs: 1,
                done: completed.grade.done ? 1 : 0,
                trusted: completed.grade.trusted ? 1 : 0,
              }}
            />
          )}
        </div>

        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[0.875rem] text-ink-2">
          {cancelConf && (
            <span className="inline-flex flex-wrap items-center gap-1.5">
              <span>Cancelled, renewal off</span>
              <Evidence confirmation={cancelConf} onSelect={setActiveConfirmation} />
            </span>
          )}
          {payConf && (
            <>
              <span aria-hidden="true">·</span>
              <span className="inline-flex flex-wrap items-center gap-1.5">
                <span>Paid invoice</span>
                <Evidence confirmation={payConf} onSelect={setActiveConfirmation} />
              </span>
            </>
          )}
          {disputeConf && (
            <>
              <span aria-hidden="true">·</span>
              <span className="inline-flex flex-wrap items-center gap-1.5">
                <span>Late charge disputed</span>
                <Evidence confirmation={disputeConf} onSelect={setActiveConfirmation} />
              </span>
            </>
          )}
          <span aria-hidden="true">·</span>
          <span>
            <span className="num">{completed.counts.blocked}</span> clicks blocked ·{" "}
            <span className="num">{completed.counts.approvals}</span> approval
          </span>
        </div>
      </div>

      <button
        type="button"
        onClick={() => setTab("receipt")}
        className="bg-ink text-white px-4 py-2 min-h-[44px] rounded-[2px] text-[0.875rem] font-medium shrink-0 cursor-pointer hover:bg-ink-2 transition-colors duration-120"
      >
        Open receipt
      </button>
    </div>
  );
}
