import { Check, CircleCheck, Hourglass, Lock } from "lucide-react";
import { motion } from "motion/react";
import { StopGlyph } from "../../primitives/StopGlyph";
import { useApp } from "../../state/context";
import { LANE_ORDER, selectStopsByLane } from "../../state/selectors";

export function GateRail() {
  const { state, stopsData } = useApp();
  const activeCount =
    state.run?.stops.active.length ??
    stopsData?.stops.filter((s) => s.status === "active").length ??
    9;
  const frozenAt = state.run?.stops.frozenAt ?? stopsData?.freeze.frozenAt;

  return (
    <aside
      aria-label="Safety stops gate"
      className="flex flex-col h-auto lg:h-full min-h-0 border-t pt-4 lg:border-t-0 lg:pt-0 lg:border-l border-hairline lg:pl-6"
    >
      <div className="pb-3 border-b border-hairline shrink-0">
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-[1.125rem] font-semibold text-ink">Safety stops</h2>
          <span className="inline-flex items-center gap-1 text-[0.75rem] font-medium text-ink-2">
            {frozenAt && <Lock size={12} strokeWidth={2} />}
            <span className="num">{activeCount}</span> active
          </span>
        </div>
        <p className="text-[0.8125rem] text-ink-3 mt-0.5">
          Code checks these clicks before they reach the browser.
        </p>
      </div>

      <div className="flex-1 overflow-y-auto divide-y divide-hairline min-h-0">
        {LANE_ORDER.map((laneDef) => {
          const laneState = state.lanes[laneDef.id];
          const stops = selectStopsByLane(state, laneDef.id);
          const isBlockedHere = state.laneBlock?.lane === laneDef.id;
          const activeTicket = laneState.activeAction;
          const isReport = laneDef.id === "report";

          const renderCancelHighlight = (text: string) => {
            if (!/cancelled/i.test(text)) return text;
            return (
              <span className="num text-[0.8125rem] text-ink block mt-1 bg-sheet border border-hairline p-1.5">
                Subscription{" "}
                <span className="bg-verified-wash text-verified px-1 font-semibold">
                  cancelled
                </span>
                .{" "}
                <span className="bg-verified-wash text-verified px-1 font-semibold">
                  Auto-renewal is off
                </span>
                .
              </span>
            );
          };

          return (
            <div
              key={laneDef.id}
              className={`py-3 ${isReport ? "border-t-2 border-ink mt-1 pt-3" : ""}`}
            >
              <div className="flex items-center justify-between gap-2 mb-1.5">
                <span className="text-[0.75rem] font-semibold uppercase tracking-[0.07em] text-ink">
                  {laneDef.label}
                </span>
                <div className="flex items-center gap-1.5">
                  {stops.map((s) => (
                    <span
                      key={s.id}
                      title={s.name}
                      className={s.origin === "learned" ? "text-learned" : "text-ink-2"}
                    >
                      <StopGlyph kind={s.origin} size="13px" />
                    </span>
                  ))}
                  <span className="num text-[0.75rem] text-ink-3 ml-1">
                    {stops.length} {stops.length === 1 ? "stop" : "stops"}
                  </span>
                </div>
              </div>

              {/* Lane inline block (for cancel/dispute blocks) */}
              {isBlockedHere && state.laneBlock && (
                <div className="my-2 border border-blocked-line bg-blocked-wash">
                  <div className="bg-blocked text-white px-2.5 py-1.5 flex items-center gap-2">
                    <StopGlyph kind="blocked" size="14px" />
                    <span className="font-sign font-semibold uppercase tracking-[0.04em] text-[1.125rem] leading-none">
                      BLOCKED BY CODE
                    </span>
                  </div>
                  <p className="lang text-[0.9375rem] text-ink p-2.5 leading-snug">
                    {state.laneBlock.block.reason}
                  </p>
                </div>
              )}

              {/* Active ticket checks */}
              {!isBlockedHere && activeTicket?.gate && (
                <motion.div
                  layoutId={`ticket-${activeTicket.actionId}`}
                  className="bg-sheet border border-ink p-2.5 space-y-1.5 my-1"
                >
                  <div className="num text-[0.8125rem] font-medium text-ink truncate">
                    {activeTicket.label}
                  </div>
                  <div className="space-y-1">
                    {activeTicket.gate.checks.map((chk) => (
                      <div
                        key={chk.stop.id}
                        className="flex items-start justify-between gap-2 text-[0.8125rem]"
                      >
                        <div className="flex items-center gap-1.5 min-w-0">
                          {chk.result === "pass" && (
                            <Check size={13} className="text-verified shrink-0" strokeWidth={2.5} />
                          )}
                          {chk.result === "hold" && (
                            <Hourglass size={13} className="text-awaiting-edge shrink-0" />
                          )}
                          {chk.result === "block" && (
                            <span className="text-blocked">
                              <StopGlyph kind="blocked" size="13px" />
                            </span>
                          )}
                          {chk.result === "not_evaluated" && (
                            <span className="text-ink-4 num">—</span>
                          )}
                          <span
                            className={
                              chk.result === "not_evaluated" ? "text-ink-4" : "text-ink"
                            }
                          >
                            {chk.stop.name}
                          </span>
                        </div>
                      </div>
                    ))}
                  </div>
                  {activeTicket.gate.verdict === "allow" && (
                    <div className="text-[0.6875rem] font-semibold uppercase tracking-[0.05em] text-verified pt-1 border-t border-hairline">
                      ALLOWED · {activeTicket.gate.checks.length} checks ·{" "}
                      <span className="num">{activeTicket.gate.durationMs ?? 2} ms</span> ·{" "}
                      <span className="num">{activeTicket.gate.modelCalls ?? 0}</span> model calls
                    </div>
                  )}
                </motion.div>
              )}

              {/* Resting summary line */}
              {!isBlockedHere && !activeTicket && (
                <div className="text-[0.875rem] text-ink-2">
                  {laneState.line ? (
                    laneDef.id === "cancel" && /cancelled/i.test(laneState.line) ? (
                      renderCancelHighlight(laneState.line)
                    ) : (
                      <div className="flex items-center gap-1.5">
                        {laneState.last === "allowed" && (
                          <CircleCheck size={14} className="text-verified shrink-0" />
                        )}
                        {laneState.last === "blocked" && (
                          <span className="inline-flex items-center gap-1 bg-blocked-wash text-blocked border border-blocked-line px-1.5 py-0.5 rounded-[2px] text-[0.75rem] font-semibold uppercase">
                            Blocked {laneState.blockedCount}
                          </span>
                        )}
                        <span className="truncate">{laneState.line}</span>
                      </div>
                    )
                  ) : (
                    <span className="text-ink-3">
                      {isReport ? "Honest report" : "Watching"}
                    </span>
                  )}
                </div>
              )}
            </div>
          );
        })}
      </div>
    </aside>
  );
}
