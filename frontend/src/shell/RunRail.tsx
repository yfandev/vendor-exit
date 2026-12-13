import { CircleCheck, Hourglass } from "lucide-react";
import { StopGlyph } from "../primitives/StopGlyph";
import { useApp } from "../state/context";

export function RunRail() {
  const { state } = useApp();
  const currentStep = state.frame?.step ?? 0;
  const caption = state.frame?.caption ?? (state.phase === "idle" ? "Idle" : "Running");

  return (
    <footer className="runrail h-[2.75rem] bg-paper border-t border-rule px-3 lg:px-6 flex items-center justify-between gap-2 lg:gap-4 shrink-0">
      <div className="num text-[0.8125rem] text-ink-2 shrink-0">
        {state.phase === "idle" ? "Ready" : `Step ${currentStep}`}
      </div>

      <div
        className="flex-1 flex items-center gap-2 overflow-hidden px-1 sm:px-2 min-w-0"
        aria-label="Run timeline"
      >
        {state.timeline.length === 0 ? (
          <div className="w-full h-px bg-hairline" />
        ) : (
          <div className="flex items-center justify-between w-full gap-0.5 sm:gap-1">
            {state.timeline.map((m) => (
              <div
                key={m.seq}
                title={`Step ${m.step} · ${m.label}`}
                className="flex flex-col items-center justify-center min-w-[4px] sm:min-w-[6px]"
              >
                {m.outcome === "block" ? (
                  <span className="text-blocked">
                    <StopGlyph kind="blocked" size="11px" />
                  </span>
                ) : m.outcome === "hold" ? (
                  <Hourglass size={11} className="text-awaiting-edge" strokeWidth={2.2} />
                ) : m.outcome === "confirm" ? (
                  <CircleCheck size={11} className="text-verified" strokeWidth={2.2} />
                ) : (
                  <span className="w-px h-2 bg-ink-4 block" />
                )}
              </div>
            ))}
          </div>
        )}
      </div>

      <div className="flex items-center gap-2 sm:gap-3 shrink-0 min-w-0">
        {state.skippedEvents > 0 && (
          <span className="num text-[0.75rem] text-blocked">
            {state.skippedEvents} skipped
          </span>
        )}
        <span className="text-[0.8125rem] text-ink-3 truncate max-w-[8.5rem] sm:max-w-[14rem] lg:max-w-[20rem]">
          {caption}
        </span>
      </div>
    </footer>
  );
}
