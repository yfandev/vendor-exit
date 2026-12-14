import { useApp } from "../../state/context";
import { LoopAct } from "./LoopAct";
import { ReplayAct } from "./ReplayAct";
import { ScoresAct } from "./ScoresAct";

export function LabView() {
  const { labAct, setLabAct, benchData, state } = useApp();

  const checking = benchData?.groups.find((g) => g.id === "checking");
  const proposalsCount = Object.keys(state.proposals).length || benchData?.stops.learned || 7;

  const acts = [
    {
      id: 0 as const,
      name: "Replay",
      summary: "Before and after learning, side by side on the same chore.",
      content: <ReplayAct />,
    },
    {
      id: 1 as const,
      name: "Loop",
      summary: `${proposalsCount} stops learned from 7 chores. ${proposalsCount} kept.`,
      content: <LoopAct />,
    },
    {
      id: 2 as const,
      name: "Scores",
      summary: checking?.totals.before && checking?.totals.after
        ? `Trusted on chores it never learned from: ${checking.totals.before.trusted}/${checking.totals.before.runs} → ${checking.totals.after.trusted}/${checking.totals.after.runs} (${benchData?.source === "official_harbor" ? "official Harbor" : "Training Mirror"})`
        : "No runs recorded yet.",
      content: <ScoresAct />,
    },
  ];

  return (
    <div className="h-full flex flex-col justify-between gap-2 min-h-0">
      {acts.map((act) => {
        const open = labAct === act.id;
        return (
          <section
            key={act.id}
            className={`border-t border-rule bg-sheet ${
              open
                ? "flex-1 flex flex-col min-h-0 p-3 sm:p-5 overflow-y-auto"
                : "min-h-[3.5rem] lg:h-[3.5rem] shrink-0"
            }`}
          >
            {open ? (
              <div className="space-y-4">
                <div className="flex flex-wrap items-baseline justify-between gap-2 sm:gap-4 border-b border-hairline pb-2">
                  <div className="flex flex-wrap items-baseline gap-2 sm:gap-3">
                    <h2 className="text-[1.125rem] font-semibold text-ink">{act.name}</h2>
                    <span className="lang text-[0.9375rem] text-ink-2">{act.summary}</span>
                  </div>
                </div>
                {act.content}
              </div>
            ) : (
              <button
                type="button"
                onClick={() => setLabAct(act.id)}
                className="w-full min-h-[3.5rem] py-2 lg:py-0 lg:h-full px-3 sm:px-5 flex items-center justify-between gap-4 text-left hover:bg-sunk cursor-pointer transition-colors duration-120"
              >
                <div className="flex items-baseline gap-4 min-w-0">
                  <span className="text-[1rem] font-semibold text-ink shrink-0">{act.name}</span>
                  <span className="lang text-[0.9375rem] text-ink-2 truncate">{act.summary}</span>
                </div>
                <span className="text-[0.8125rem] text-ink-3 shrink-0">Open</span>
              </button>
            )}
          </section>
        );
      })}
    </div>
  );
}
