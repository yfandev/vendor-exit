import { useEffect, useState } from "react";
import type { RecordedRun, RecordedRunId } from "../data/recordedRuns";

export interface RecordedRunFallbackProps {
  runs: readonly RecordedRun[];
  initialRunId?: RecordedRunId;
  heading?: string;
  description?: string;
  buttonLabel?: string;
  hideButtonLabel?: string;
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
  compact?: boolean;
}

const toggleBtnClass =
  "inline-flex min-h-[44px] items-center justify-center rounded-[2px] border border-rule-strong bg-sheet px-4 py-2 text-[0.875rem] font-semibold text-ink cursor-pointer hover:bg-sunk transition-colors duration-120";

export function RecordedRunFallback({
  runs,
  initialRunId,
  heading = "Recorded Notte proof",
  description,
  buttonLabel = "Watch recorded Notte run",
  hideButtonLabel = "Hide recording",
  open,
  onOpenChange,
  compact = false,
}: RecordedRunFallbackProps) {
  const [internalOpen, setInternalOpen] = useState(false);
  const [selectedId, setSelectedId] = useState<RecordedRunId>(
    () => initialRunId ?? runs[0]?.id ?? "hatchwork",
  );
  const [videoError, setVideoError] = useState(false);

  const isOpen = open !== undefined ? open : internalOpen;
  const active = runs.find((run) => run.id === selectedId) ?? runs[0];

  useEffect(() => {
    if (initialRunId && runs.some((run) => run.id === initialRunId)) {
      setSelectedId(initialRunId);
    }
  }, [initialRunId, runs]);

  if (!active) return null;

  const setOpen = (next: boolean) => {
    if (open === undefined) setInternalOpen(next);
    onOpenChange?.(next);
  };

  const selectRun = (id: RecordedRunId) => {
    setSelectedId(id);
    setVideoError(false);
  };

  return (
    <section
      aria-label={heading}
      className={compact ? "mt-4 border-t border-hairline pt-4 space-y-3" : "border-t border-hairline pt-5 space-y-3"}
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0 space-y-0.5">
          <h3 className="text-[0.9375rem] font-semibold text-ink">{heading}</h3>
          {description && (
            <p className="text-[0.875rem] text-ink-3 break-words">{description}</p>
          )}
        </div>
        <button
          type="button"
          className={`${toggleBtnClass} shrink-0`}
          aria-expanded={isOpen}
          onClick={() => {
            setVideoError(false);
            setOpen(!isOpen);
          }}
        >
          {isOpen ? hideButtonLabel : buttonLabel}
        </button>
      </div>

      {isOpen && (
        <div className="space-y-3">
          {runs.length > 1 && (
            <div className="flex flex-wrap gap-2" role="group" aria-label="Choose recorded run">
              {runs.map((run) => {
                const current = run.id === active.id;
                return (
                  <button
                    key={run.id}
                    type="button"
                    aria-pressed={current}
                    onClick={() => selectRun(run.id)}
                    className={`inline-flex min-h-[44px] items-center rounded-[2px] border px-3.5 py-2 text-[0.875rem] font-medium cursor-pointer transition-colors duration-120 ${
                      current
                        ? "border-ink bg-ink text-white"
                        : "border-rule bg-sheet text-ink hover:bg-sunk"
                    }`}
                  >
                    {run.title}
                  </button>
                );
              })}
            </div>
          )}

          <div className="rounded-sm border border-obsidian-line bg-obsidian p-3 sm:p-4 text-on-obsidian space-y-2.5">
            {videoError ? (
              <p role="status" className="text-sm text-on-obsidian-2 py-6">
                Could not play this MP4 inline in this browser. Use Download MP4 below.
              </p>
            ) : (
              <video
                key={active.id}
                aria-label={`${active.title} Notte recording`}
                className="w-full max-h-[30rem] rounded-sm border border-obsidian-line bg-obsidian"
                controls
                playsInline
                preload="metadata"
                poster={active.poster}
                src={`${active.src}#t=${active.startAtSeconds}`}
                onError={() => setVideoError(true)}
              />
            )}

            <p className="text-[0.875rem] text-on-obsidian break-words">{active.summary}</p>
            <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 text-xs text-on-obsidian-2">
              <span className="min-w-0 break-words">
                {active.scopeLabel} · {active.recordedAt} ({active.durationLabel}) · Confirmation{" "}
                <span className="font-mono text-on-obsidian">{active.confirmation}</span> · Notte{" "}
                <span className="font-mono break-all text-on-obsidian">{active.sessionId}</span>
              </span>
              <a
                href={active.src}
                download={`${active.id}-cancel-notte.mp4`}
                className="underline underline-offset-4 text-on-obsidian shrink-0"
              >
                Download MP4
              </a>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
