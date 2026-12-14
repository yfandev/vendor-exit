import { useState } from "react";
import { ArrowUp, Check, Copy } from "lucide-react";
import type { BenchGroup } from "../../contracts/api";
import { formatBenchResult } from "../../lib/benchResult";
import { Marks } from "../../primitives/Marks";
import { useApp } from "../../state/context";

export function ScoresAct() {
  const { benchData } = useApp();
  const [compact, setCompact] = useState(false);
  const [copiedAt, setCopiedAt] = useState<string | null>(null);

  if (!benchData) {
    return (
      <div className="h-[34rem] flex items-center justify-center text-ink-3">
        Loading benchmark results...
      </div>
    );
  }

  const checking = benchData.groups.find((g) => g.id === "checking");
  const surprise = benchData.groups.find((g) => g.id === "surprise");
  const surpriseRan = Boolean(surprise?.totals.after && surprise.totals.after.runs > 0);

  const unseenBefore =
    (checking?.totals.before?.trusted ?? 0) +
    (surpriseRan ? surprise?.totals.before?.trusted ?? 0 : 0);
  const unseenAfter =
    (checking?.totals.after?.trusted ?? 0) +
    (surpriseRan ? surprise?.totals.after?.trusted ?? 0 : 0);
  const unseenTotal =
    (checking?.totals.after?.runs ?? 7) +
    (surpriseRan ? surprise?.totals.after?.runs ?? 6 : 0);

  const exportText = formatBenchResult(benchData, { compact });
  const isMirror = benchData.source === "local_mirror";

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(exportText);
      const now = new Intl.DateTimeFormat("en-US", {
        timeZone: "America/Los_Angeles",
        hour12: false,
        hour: "2-digit",
        minute: "2-digit",
        second: "2-digit",
      }).format(new Date());
      setCopiedAt(now);
      window.setTimeout(() => setCopiedAt(null), 3000);
    } catch {
      setCopiedAt("Select text manually");
    }
  };

  const renderGroup = (g: BenchGroup, subtitle: string) => {
    const title =
      g.id === "learning"
        ? `LEARNING · ${g.chores.length || 7}`
        : g.id === "checking"
          ? `CHECKING · ${g.chores.length || 7}`
          : "SURPRISE · 6";

    const trustedDelta =
      g.totals.before && g.totals.after
        ? g.totals.after.trusted - g.totals.before.trusted
        : null;

    return (
      <div
        key={g.id}
        className="space-y-2.5 border-b pb-4 lg:border-b-0 lg:pb-0 lg:pr-4 lg:border-r lg:last:border-r-0 border-hairline min-w-0"
      >
        <div>
          <div className="text-[0.75rem] font-semibold uppercase tracking-[0.07em] text-ink">
            {title}
          </div>
          <div className="text-[0.8125rem] text-ink-3">{subtitle}</div>
        </div>

        {g.chores.length === 0 ? (
          <div className="border-t-2 border-ink pt-3 space-y-1">
            <div className="num text-[1.5rem] text-ink-3">—</div>
            <div className="text-[0.9375rem] text-ink-2">Not run yet</div>
            <div className="text-[0.8125rem] text-ink-3">Released 15:45 PT</div>
          </div>
        ) : (
          <>
            <div className="flex items-baseline justify-between border-b-2 border-ink pb-2">
              <div className="space-y-0.5">
                <div className="text-[0.875rem] text-ink-2">
                  Trusted{" "}
                  <span className="num text-[1.25rem] font-medium text-ink ml-1">
                    {g.totals.before?.trusted ?? 0} → {g.totals.after?.trusted ?? 0}
                  </span>
                </div>
                <div className="text-[0.8125rem] text-ink-3">
                  Done{" "}
                  <span className="num text-ink-2 ml-1">
                    {g.totals.before?.done ?? 0} → {g.totals.after?.done ?? 0}
                  </span>
                </div>
              </div>
              {trustedDelta !== null && trustedDelta > 0 && (
                <span className="num inline-flex items-center gap-0.5 text-[1rem] font-medium text-ink">
                  <ArrowUp size={14} className="text-verified" />
                  +{trustedDelta}
                </span>
              )}
            </div>

            <div className="divide-y divide-hairline">
              {g.chores.map((c) => (
                <div
                  key={c.chore}
                  className="py-1 flex items-center justify-between gap-2 text-[0.8125rem]"
                >
                  <span className="num text-ink truncate">{c.chore}</span>
                  <div className="flex items-center gap-3 shrink-0">
                    <Marks marks={c.before} />
                    <Marks marks={c.after} />
                  </div>
                </div>
              ))}
            </div>
          </>
        )}
      </div>
    );
  };

  return (
    <div className="space-y-4">
      {/* Hero Line */}
      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-hairline pb-3">
        <div>
          <div className="text-[1.125rem] font-semibold text-ink">
            Trusted on chores it never learned from
          </div>
          <div className="flex items-baseline gap-3 mt-1" data-tier="20">
            <span className="num text-[2.25rem] sm:text-[3.25rem] leading-none font-medium text-ink">
              {unseenBefore} → {unseenAfter}
            </span>
            <span className="num text-[1.25rem] sm:text-[1.5rem] text-ink-3">of {unseenTotal}</span>
          </div>
        </div>

        <div className="text-left sm:text-right space-y-1">
          <div className="inline-block px-2 py-0.5 border border-ink bg-sheet hatch text-[0.75rem] font-semibold uppercase tracking-[0.06em] text-ink">
            {benchData.source === "official_harbor"
              ? `OFFICIAL · Harbor · k=${benchData.runsPerChore}`
              : `TRAINING MIRROR · ${benchData.runsPerChore} run per chore`}
          </div>
          <div className="text-[0.8125rem] text-ink-3">
            stops FROZEN 15:30 PT
          </div>
        </div>
      </div>

      {/* Three separated groups */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        {renderGroup(
          benchData.groups.find((g) => g.id === "learning")!,
          "the agent learned from these",
        )}
        {renderGroup(
          benchData.groups.find((g) => g.id === "checking")!,
          "never learned from",
        )}
        {renderGroup(
          benchData.groups.find((g) => g.id === "surprise")!,
          "released 15:45 PT",
        )}
      </div>

      {/* Proposed chore + caveats + copy export */}
      <div className="border-t border-rule pt-3 grid grid-cols-1 lg:grid-cols-[minmax(0,1fr)_28rem] gap-4 items-start">
        <div className="space-y-2">
          {benchData.proposedChore && (
            <div className="flex flex-wrap items-center gap-3 text-[0.9375rem]">
              <span className="text-ink-2">New chore proposed:</span>
              <span className="num font-medium text-ink">{benchData.proposedChore.name}</span>
              <Marks marks={benchData.proposedChore.before} />
              <span className="num text-ink-3">→</span>
              <Marks marks={benchData.proposedChore.after} />
            </div>
          )}
          <p className="text-[0.8125rem] text-ink-3">
            <span className="num">{unseenTotal}</span> unseen chores. One chore flipping moves this
            score by <span className="num">{Math.round(100 / Math.max(1, unseenTotal))}</span>{" "}
            points. The world is simulated.
          </p>
        </div>

        <div className="space-y-1.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <button
              type="button"
              onClick={() => void handleCopy()}
              className="inline-flex items-center gap-2 bg-ink text-white px-3.5 py-2 min-h-[44px] lg:min-h-0 lg:py-1.5 rounded-[2px] text-[0.8125rem] font-medium cursor-pointer hover:bg-ink-2"
            >
              {copiedAt ? <Check size={14} /> : <Copy size={14} />}
              <span>
                {copiedAt
                  ? `Copied ${copiedAt}`
                  : isMirror
                    ? "Copy mirror result"
                    : "Copy Bench result"}
              </span>
            </button>

            <button
              type="button"
              onClick={() => setCompact((c) => !c)}
              className="min-h-[44px] lg:min-h-0 px-1 text-[0.75rem] text-ink-3 hover:text-ink underline cursor-pointer"
            >
              {compact ? "Full format" : "Compact format"}
            </button>
          </div>
          {isMirror && (
            <div className="text-[0.75rem] text-ink-3">
              These are mirror numbers. The Bench result field asks for official Harbor scores.
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
