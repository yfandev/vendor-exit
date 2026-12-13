import { History, Lock, WifiOff } from "lucide-react";
import type { Source } from "../contracts/events";
import { Timer } from "../primitives/Timer";
import { useApp } from "../state/context";
import type { ViewTab } from "../state/state";

const TABS: { id: ViewTab; label: string }[] = [
  { id: "live", label: "Live" },
  { id: "lab", label: "Lab" },
  { id: "ledger", label: "Ledger" },
  { id: "receipt", label: "Receipt" },
];

export function TopBar() {
  const { state, tab, setTab, availability, stopsData, switchSource } = useApp();
  const vendorName = state.run?.vendor?.name;
  const profile = state.run?.profile;
  const activeStopsCount =
    state.run?.stops.active.length ??
    stopsData?.stops.filter((s) => s.status === "active").length ??
    9;
  const frozenAt = state.run?.stops.frozenAt ?? stopsData?.freeze.frozenAt;
  const hashMismatch =
    stopsData?.freeze.setHash &&
    stopsData?.freeze.currentSetHash &&
    stopsData.freeze.setHash !== stopsData.freeze.currentSetHash;

  const isRunning =
    state.phase === "running" ||
    state.phase === "intercepted" ||
    state.phase === "awaiting_approval" ||
    state.phase === "resuming";

  const still = new URLSearchParams(window.location.hash.split("?")[1] ?? "").get("still") === "1";

  return (
    <header className="topbar h-[3.5rem] bg-paper border-b border-rule px-6 flex items-center justify-between gap-4 shrink-0">
      {/* Left: wordmark + vendor + profile */}
      <div className="flex items-center gap-3 min-w-0">
        <button
          type="button"
          onClick={() => setTab("live")}
          className="font-semibold text-[1.125rem] tracking-[-0.015em] text-ink whitespace-nowrap cursor-pointer"
        >
          Vendor Exit
        </button>
        {vendorName && (
          <>
            <span className="w-px h-4 bg-rule shrink-0" aria-hidden="true" />
            <span className="text-[0.9375rem] text-ink-2 truncate">
              {vendorName}
              {profile ? ` · ${profile.userName} / ${profile.orgName}` : ""}
            </span>
          </>
        )}
      </div>

      {/* Center: four tabs, no icons or key numerals */}
      <nav aria-label="Primary views" className="flex items-stretch h-full gap-6">
        {TABS.map((t) => {
          const active = tab === t.id;
          return (
            <button
              key={t.id}
              type="button"
              onClick={() => setTab(t.id)}
              aria-current={active ? "page" : undefined}
              className={`h-full px-1 text-[1rem] font-medium transition-colors duration-120 border-b-2 cursor-pointer ${
                active
                  ? "text-ink border-ink"
                  : "text-ink-3 border-transparent hover:text-ink"
              }`}
            >
              {t.label}
            </button>
          );
        })}
      </nav>

      {/* Right: source switch + badge + run clock + freeze seal */}
      <div className="flex items-center gap-3 shrink-0">
        <div
          className="hidden md:inline-flex items-center border border-rule bg-sheet rounded-[2px] overflow-hidden"
          role="group"
          aria-label="Run source"
        >
          {(["live", "recorded", "mirror"] as Source[]).map((src) => {
            const selected = state.source === src;
            const info = availability[src];
            const label =
              src === "live" ? "Live" : src === "recorded" ? "Recorded" : "Mirror";
            return (
              <button
                key={src}
                type="button"
                onClick={() => switchSource(src)}
                disabled={!info.available}
                title={!info.available ? info.reason : `Switch source to ${label}`}
                aria-pressed={selected}
                className={`px-2 py-1 text-[0.75rem] font-medium border-r last:border-r-0 border-hairline transition-colors duration-120 ${
                  selected
                    ? "bg-ink text-white"
                    : info.available
                      ? "text-ink-2 hover:bg-sunk cursor-pointer"
                      : "text-ink-4 cursor-not-allowed"
                }`}
              >
                {label}
              </button>
            );
          })}
        </div>

        {/* Always-honest source badge */}
        <div className="flex items-center gap-2">
          {state.source === "live" && state.connection === "online" && (
            <>
              <span className="inline-flex items-center px-2 py-0.5 rounded-[2px] bg-ink text-white text-[0.75rem] font-semibold uppercase tracking-[0.06em]">
                LIVE
              </span>
              <span className="text-[0.8125rem] text-ink-3 hidden xl:inline">
                {state.lagSeconds >= 2 ? `${state.lagSeconds} s behind` : "no mocks"}
              </span>
            </>
          )}
          {state.source === "live" && state.connection === "degraded" && (
            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-[2px] border border-blocked text-blocked bg-blocked-wash text-[0.75rem] font-semibold uppercase tracking-[0.06em]">
              <WifiOff size={12} strokeWidth={2} />
              <span>LIVE · connection lost</span>
            </span>
          )}
          {state.source === "recorded" && (
            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-[2px] border border-ink text-ink bg-sheet text-[0.75rem] font-semibold uppercase tracking-[0.06em]">
              <History size={12} strokeWidth={2} />
              <span>RECORDED REPLAY</span>
            </span>
          )}
          {state.source === "mirror" && (
            <>
              <span className="inline-flex items-center px-2 py-0.5 rounded-[2px] border border-ink text-ink bg-sheet hatch text-[0.75rem] font-semibold uppercase tracking-[0.06em]">
                LOCAL MIRROR
              </span>
              <span className="text-[0.8125rem] text-ink-3 hidden xl:inline">
                engine/ in this tab
              </span>
            </>
          )}
        </div>

        <Timer
          startedAt={state.run?.startedAt}
          running={isRunning && !still}
          frozenMs={state.phase === "completed" || still ? undefined : undefined}
        />

        {/* Freeze seal linking to View C */}
        <button
          type="button"
          onClick={() => setTab("ledger")}
          className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded-[2px] border text-[0.75rem] font-medium cursor-pointer transition-colors duration-120 ${
            hashMismatch
              ? "border-blocked bg-blocked-wash text-blocked font-semibold uppercase tracking-[0.05em]"
              : frozenAt
                ? "border-ink bg-sheet hatch text-ink"
                : "border-rule bg-sheet text-ink-2"
          }`}
        >
          {frozenAt && <Lock size={12} strokeWidth={2} />}
          <span className="num">{activeStopsCount}</span>
          <span>
            {hashMismatch
              ? "CHANGED AFTER FREEZE"
              : frozenAt
                ? "stops · FROZEN 15:30 PT"
                : "stops · not frozen yet"}
          </span>
        </button>
      </div>
    </header>
  );
}
