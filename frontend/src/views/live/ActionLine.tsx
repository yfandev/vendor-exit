import { motion } from "motion/react";
import { useApp } from "../../state/context";

export function ActionLine() {
  const { state } = useApp();
  const activeAction = state.activeActionId ? state.actions[state.activeActionId] : undefined;
  const showTicket =
    activeAction &&
    activeAction.lane &&
    state.phase === "running" &&
    state.lanes[activeAction.lane]?.activeAction?.actionId === activeAction.actionId;

  const sentence = showTicket
    ? "About to click"
    : state.frame?.sentence || state.frame?.caption || "Starting run.";

  const seenFacts = state.seen.slice(-4);

  return (
    <div className="action-line min-h-[6rem] h-auto lg:h-[6rem] border-t border-hairline pt-3 flex flex-col justify-between gap-2 shrink-0">
      <div className="flex flex-wrap lg:flex-nowrap items-center gap-2 lg:gap-3 min-w-0">
        <p className="lang text-[1.25rem] lg:text-[1.375rem] leading-snug text-ink lg:truncate">{sentence}</p>
        {showTicket && activeAction && (
          <motion.span
            layoutId={`ticket-${activeAction.actionId}`}
            className="inline-flex items-center gap-2 bg-sheet border border-ink px-2.5 py-1 rounded-[2px] shrink-0 max-w-full"
          >
            <span className="text-[0.6875rem] font-semibold uppercase tracking-[0.07em] text-ink-2 shrink-0">
              {activeAction.lane?.replace("_", " & ")}
            </span>
            <span className="num text-[0.875rem] text-ink truncate">{activeAction.label}</span>
          </motion.span>
        )}
      </div>

      <div className="flex flex-wrap lg:flex-nowrap items-center gap-2 lg:gap-3 overflow-hidden text-[0.8125rem]">
        <span className="text-ink-3 shrink-0">Seen so far</span>
        <div className="flex flex-wrap lg:flex-nowrap items-center gap-2 lg:gap-2.5 lg:truncate">
          {seenFacts.length === 0 ? (
            <span className="text-ink-4">—</span>
          ) : (
            seenFacts.map((f, idx) => (
              <span
                key={`${f.label}-${f.value}-${idx}`}
                className="num inline-flex items-center gap-1 text-ink-2 bg-sunk px-2 py-0.5 rounded-[2px]"
              >
                <span className="text-ink-3 text-[0.75rem]">{f.label}:</span>
                <span className="text-ink">{f.value}</span>
              </span>
            ))
          )}
        </div>
      </div>
    </div>
  );
}
