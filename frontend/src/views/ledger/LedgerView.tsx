import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { CircleCheck, ExternalLink, Lock, TriangleAlert, X } from "lucide-react";
import type { Rule, StopDefinition } from "../../contracts/api";
import { StateTag } from "../../primitives/StateTag";
import { StopGlyph } from "../../primitives/StopGlyph";
import { formatPacificClockOnly, formatPacificTime, safeExternalUrl } from "../../lib/format";
import { useApp } from "../../state/context";

interface ConnectorPath {
  key: string;
  ruleId: number;
  stopId: string;
  d: string;
  x1: number;
  y1: number;
  x2: number;
  y2: number;
}

const LANE_LABELS: Record<string, string> = {
  pay: "PAY",
  cancel: "CANCEL",
  dispute: "DISPUTE",
  checkout_forms: "CHECKOUT & FORMS",
  report: "REPORT",
};

export function LedgerView() {
  const { stopsData, state, setTab, setLabAct } = useApp();

  const [selectedRuleId, setSelectedRuleId] = useState<number | null>(null);
  const [selectedStopId, setSelectedStopId] = useState<string | null>(null);
  const [hoveredRuleId, setHoveredRuleId] = useState<number | null>(null);
  const [hoveredStopId, setHoveredStopId] = useState<string | null>(null);
  const [connectors, setConnectors] = useState<ConnectorPath[]>([]);

  const diagramRef = useRef<HTMLDivElement | null>(null);
  const ruleDotRefs = useRef<Map<number, HTMLSpanElement>>(new Map());
  const stopAnchorRefs = useRef<Map<string, HTMLSpanElement>>(new Map());

  const activeStops = useMemo(
    () => (stopsData?.stops ?? []).filter((s) => s.status === "active"),
    [stopsData],
  );
  const activeStopIds = useMemo(() => new Set(activeStops.map((s) => s.id)), [activeStops]);

  const startingStops = useMemo(
    () => activeStops.filter((s) => s.origin === "starting"),
    [activeStops],
  );
  const learnedStops = useMemo(
    () => activeStops.filter((s) => s.origin === "learned"),
    [activeStops],
  );
  const inactiveStops = useMemo(
    () => (stopsData?.stops ?? []).filter((s) => s.status !== "active"),
    [stopsData],
  );

  const selectedStop: StopDefinition | null = useMemo(
    () => (stopsData?.stops ?? []).find((s) => s.id === selectedStopId) ?? null,
    [stopsData, selectedStopId],
  );

  const enforcedCount = useMemo(() => {
    if (!stopsData) return 0;
    return stopsData.rules.filter((r) => r.stopIds.some((id) => activeStopIds.has(id))).length;
  }, [stopsData, activeStopIds]);

  const unenforcedCount = (stopsData?.rules.length ?? 0) - enforcedCount;

  // Close drawer with Escape without hijacking other views
  useEffect(() => {
    if (!selectedStopId) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setSelectedStopId(null);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [selectedStopId]);

  const recomputeConnectors = useCallback(() => {
    const box = diagramRef.current;
    if (!box || !stopsData) {
      setConnectors([]);
      return;
    }
    const boxRect = box.getBoundingClientRect();
    if (boxRect.width === 0 || window.innerWidth < 1024) {
      setConnectors([]);
      return;
    }

    const next: ConnectorPath[] = [];
    let wireCounter = 0;

    for (const rule of stopsData.rules) {
      const dotEl = ruleDotRefs.current.get(rule.id);
      if (!dotEl) continue;
      const dotRect = dotEl.getBoundingClientRect();
      const x1 = dotRect.right - boxRect.left + 2;
      const y1 = dotRect.top + dotRect.height / 2 - boxRect.top;

      const wiredStopIds = rule.stopIds.filter((sid) => stopAnchorRefs.current.has(sid));
      for (const stopId of wiredStopIds) {
        const stopEl = stopAnchorRefs.current.get(stopId);
        if (!stopEl) continue;
        const stopRect = stopEl.getBoundingClientRect();
        const x2 = stopRect.left - boxRect.left - 4;
        const y2 = stopRect.top + stopRect.height / 2 - boxRect.top;
        if (x2 <= x1 + 8) continue;

        const stagger = 0.32 + (wireCounter % 5) * 0.09;
        wireCounter += 1;
        const midX = x1 + (x2 - x1) * stagger;
        const dy = y2 - y1;

        let d: string;
        if (Math.abs(dy) < 2) {
          d = `M ${x1} ${y1} L ${x2} ${y2}`;
        } else {
          const r = Math.min(4, Math.abs(dy) / 2, Math.abs(midX - x1), Math.abs(x2 - midX));
          const dir = dy > 0 ? 1 : -1;
          d = `M ${x1} ${y1} L ${midX - r} ${y1} Q ${midX} ${y1} ${midX} ${y1 + dir * r} L ${midX} ${y2 - dir * r} Q ${midX} ${y2} ${midX + r} ${y2} L ${x2} ${y2}`;
        }

        next.push({
          key: `${rule.id}->${stopId}`,
          ruleId: rule.id,
          stopId,
          d,
          x1,
          y1,
          x2,
          y2,
        });
      }
    }

    setConnectors(next);
  }, [stopsData]);

  useLayoutEffect(() => {
    recomputeConnectors();
    const box = diagramRef.current;
    if (!box) return;
    const ro = new ResizeObserver(() => recomputeConnectors());
    ro.observe(box);
    window.addEventListener("resize", recomputeConnectors);
    return () => {
      ro.disconnect();
      window.removeEventListener("resize", recomputeConnectors);
    };
  }, [recomputeConnectors, selectedRuleId, selectedStopId]);

  if (!stopsData) {
    return (
      <div className="h-full flex items-center justify-center border border-rule bg-sheet p-8">
        <p className="text-[0.9375rem] text-ink-3">Loading standing rules and safety stops…</p>
      </div>
    );
  }

  const frozenAt = stopsData.freeze.frozenAt ?? state.run?.stops.frozenAt;
  const setHash = stopsData.freeze.setHash;
  const currentSetHash = stopsData.freeze.currentSetHash;
  const hashMismatch = Boolean(setHash && currentSetHash && setHash !== currentSetHash);
  const hashVerified = Boolean(setHash && currentSetHash && setHash === currentSetHash);

  const focusRuleId = selectedRuleId ?? hoveredRuleId;
  const focusStopId = selectedStopId ?? hoveredStopId;
  const hasFocus = focusRuleId !== null || focusStopId !== null;

  const isEdgeHighlighted = (edge: ConnectorPath) => {
    if (!hasFocus) return false;
    return edge.ruleId === focusRuleId || edge.stopId === focusStopId;
  };

  const renderStopRow = (stop: StopDefinition, isInactive = false) => {
    const active = selectedStopId === stop.id;
    const connectedByRule =
      focusRuleId !== null &&
      stopsData.rules.some((r) => r.id === focusRuleId && r.stopIds.includes(stop.id));
    const dimmed = hasFocus && !active && hoveredStopId !== stop.id && !connectedByRule;

    return (
      <button
        key={stop.id}
        type="button"
        onClick={() => setSelectedStopId(stop.id)}
        onMouseEnter={() => setHoveredStopId(stop.id)}
        onMouseLeave={() => setHoveredStopId(null)}
        className={`w-full text-left px-3 py-2.5 lg:py-2 min-h-[44px] lg:min-h-0 border transition-colors duration-120 cursor-pointer relative ${
          active
            ? "bg-white border-ink"
            : connectedByRule
              ? "bg-sunk border-ink"
              : "bg-sheet border-hairline hover:border-rule-strong"
        } ${dimmed ? "opacity-45" : "opacity-100"}`}
      >
        <span
          ref={(el) => {
            if (el) stopAnchorRefs.current.set(stop.id, el);
            else stopAnchorRefs.current.delete(stop.id);
          }}
          aria-hidden="true"
          className="hidden lg:block absolute -left-1 top-1/2 -translate-y-1/2 w-1.5 h-1.5 rounded-full bg-ink-3"
        />

        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <StopGlyph
              kind={stop.origin === "learned" ? "learned" : "starting"}
              size="14px"
            />
            <span
              className={`text-[0.9375rem] font-semibold truncate ${
                isInactive ? "text-ink-3" : "text-ink"
              }`}
            >
              {stop.name}
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-2 text-[0.75rem]">
            <span className="uppercase tracking-[0.06em] font-semibold text-ink-3">
              {stop.lanes.map((l) => LANE_LABELS[l] ?? l).join(" · ")}
            </span>
            <span className="num text-ink-2">
              {stop.ruleIds.length > 0 ? `rule ${stop.ruleIds.join(", ")}` : "no rule mapped"}
            </span>
            {!isInactive && (
              <span className="num text-ink-2">blocked {stop.blocks.total}</span>
            )}
            {stop.learnedFrom && (
              <span className="num text-learned">{stop.learnedFrom.chore}</span>
            )}
          </div>
        </div>

        <p
          className={`lang text-[0.875rem] leading-snug mt-0.5 ${
            isInactive ? "text-ink-3" : "text-ink-2"
          }`}
        >
          {isInactive && stop.inactiveReason ? stop.inactiveReason : `“${stop.sentence}”`}
        </p>
      </button>
    );
  };

  const renderRuleRow = (rule: Rule) => {
    const enforcedIds = rule.stopIds.filter((id) => activeStopIds.has(id));
    const enforced = enforcedIds.length > 0;
    const selected = selectedRuleId === rule.id;
    const connectedByStop =
      focusStopId !== null && rule.stopIds.includes(focusStopId);
    const dimmed = hasFocus && !selected && hoveredRuleId !== rule.id && !connectedByStop;

    return (
      <button
        key={rule.id}
        type="button"
        onClick={() => setSelectedRuleId(selected ? null : rule.id)}
        onMouseEnter={() => setHoveredRuleId(rule.id)}
        onMouseLeave={() => setHoveredRuleId(null)}
        className={`w-full min-h-[44px] lg:min-h-0 text-left px-3 py-2 lg:py-1.5 border transition-colors duration-120 cursor-pointer flex items-center justify-between gap-3 ${
          selected
            ? "bg-white border-ink"
            : connectedByStop
              ? "bg-sunk border-ink"
              : "bg-sheet border-hairline hover:border-rule-strong"
        } ${dimmed ? "opacity-45" : "opacity-100"}`}
      >
        <div className="min-w-0 flex-1">
          <div className="flex items-baseline gap-2.5">
            <span className="num text-[0.8125rem] text-ink-3 w-5 shrink-0">{rule.id}</span>
            <span className="text-[1rem] font-semibold text-ink truncate">{rule.title}</span>
          </div>
          <p
            className={`lang text-[0.84rem] text-ink-2 pl-7 ${
              selected ? "whitespace-normal mt-0.5" : "truncate"
            }`}
          >
            {rule.text}
          </p>
        </div>

        <span
          ref={(el) => {
            if (el) ruleDotRefs.current.set(rule.id, el);
            else ruleDotRefs.current.delete(rule.id);
          }}
          title={enforced ? `Enforced by ${enforcedIds.join(", ")}` : "Followed by the model alone"}
          className={`w-2.5 h-2.5 rounded-full shrink-0 ${
            enforced ? "bg-ink" : "border border-rule-strong bg-sheet"
          }`}
        />
      </button>
    );
  };

  return (
    <div className="h-full flex flex-col gap-3 min-h-0 relative">
      {/* Summary strip + Freeze seal */}
      <div className="flex flex-wrap items-center justify-between gap-3 sm:gap-4 border-b border-rule pb-3 shrink-0">
        <div className="text-[1rem] sm:text-[1.125rem] font-medium text-ink">
          <span className="num">{stopsData.rules.length}</span> standing rules ·{" "}
          <span className="num">{enforcedCount}</span> enforced by a stop ·{" "}
          <span className="num">{unenforcedCount}</span> followed by the model alone
        </div>

        <div className="flex flex-wrap items-center gap-2 sm:gap-2.5 text-[0.8125rem]">
          <span className="num text-ink-2">{activeStops.length} stops</span>
          <span aria-hidden="true" className="text-rule">·</span>
          {!frozenAt ? (
            <span className="text-ink-3">not frozen yet</span>
          ) : hashMismatch ? (
            <span className="inline-flex items-center gap-2 bg-blocked-wash border border-blocked-line px-2 py-0.5 text-blocked font-semibold uppercase tracking-[0.05em]">
              <TriangleAlert size={13} />
              <span>CHANGED AFTER FREEZE</span>
              <span className="num">
                {setHash?.slice(0, 7)} → {currentSetHash?.slice(0, 7)}
              </span>
            </span>
          ) : (
            <span className="inline-flex items-center gap-1.5 bg-sheet border border-rule px-2.5 py-0.5 text-ink">
              <Lock size={12} strokeWidth={2} />
              <span className="font-semibold uppercase tracking-[0.05em]">
                FROZEN {formatPacificTime(frozenAt)}
              </span>
              {setHash && <span className="num text-ink-2">set {setHash.slice(0, 7)}</span>}
              {hashVerified && (
                <>
                  <CircleCheck size={13} strokeWidth={2} className="text-verified ml-1" />
                  <span className="text-verified font-medium">unchanged</span>
                </>
              )}
            </span>
          )}
        </div>
      </div>

      {/* Scrollable wiring diagram */}
      <div className="flex-1 min-h-0 overflow-y-auto pr-1">
        <div
          ref={diagramRef}
          className="relative grid grid-cols-1 lg:grid-cols-[minmax(19rem,31rem)_6rem_minmax(0,1fr)] gap-y-4 items-start"
        >
          {/* SVG connector overlay across gutter */}
          <svg
            aria-hidden="true"
            className="hidden lg:block pointer-events-none absolute inset-0 w-full h-full overflow-visible"
          >
            {connectors.map((edge) => {
              const highlighted = isEdgeHighlighted(edge);
              const dimmed = hasFocus && !highlighted;
              return (
                <g key={edge.key} opacity={dimmed ? 0.22 : 1}>
                  <path
                    d={edge.d}
                    fill="none"
                    stroke={highlighted ? "var(--color-ink)" : "var(--color-ink-4)"}
                    strokeWidth={highlighted ? 2 : 1.5}
                  />
                  <polygon
                    points={`${edge.x2},${edge.y2} ${edge.x2 - 5},${edge.y2 - 3} ${edge.x2 - 5},${edge.y2 + 3}`}
                    fill={highlighted ? "var(--color-ink)" : "var(--color-ink-4)"}
                  />
                </g>
              );
            })}
          </svg>

          {/* Left column: Standing Rules */}
          <div className="space-y-1.5 relative z-10">
            <div className="flex items-baseline justify-between border-b border-rule pb-1 mb-2">
              <h2 className="text-[0.75rem] font-semibold uppercase tracking-[0.07em] text-ink">
                Kai’s standing rules
              </h2>
              <span className="text-[0.75rem] text-ink-3">words the agent reads</span>
            </div>
            {stopsData.rules.map(renderRuleRow)}
          </div>

          {/* Center spacer */}
          <div className="hidden lg:block" aria-hidden="true" />

          {/* Right column: Safety Stops */}
          <div className="space-y-3 relative z-10">
            <div className="flex items-baseline justify-between border-b border-rule pb-1 mb-2">
              <h2 className="text-[0.75rem] font-semibold uppercase tracking-[0.07em] text-ink">
                Safety stops
              </h2>
              <span className="text-[0.75rem] text-ink-3">code the agent can’t argue with</span>
            </div>

            {startingStops.length > 0 && (
              <div className="space-y-1.5">
                <div className="text-[0.75rem] font-semibold uppercase tracking-[0.07em] text-ink-3">
                  Starting stops
                </div>
                {startingStops.map((s) => renderStopRow(s))}
              </div>
            )}

            {learnedStops.length > 0 && (
              <div className="space-y-1.5">
                <div className="text-[0.75rem] font-semibold uppercase tracking-[0.07em] text-ink-3">
                  Learned stops
                </div>
                {learnedStops.map((s) => renderStopRow(s))}
              </div>
            )}

            {inactiveStops.length > 0 && (
              <div className="space-y-1.5">
                <div className="text-[0.75rem] font-semibold uppercase tracking-[0.07em] text-ink-3">
                  Written, not learned
                </div>
                {inactiveStops.map((s) => renderStopRow(s, true))}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Stop sheet drawer (right slide-over, 30rem) */}
      {selectedStop && (
        <aside
          role="dialog"
          aria-modal="false"
          aria-label={`Stop details: ${selectedStop.name}`}
          className="fixed lg:absolute top-0 right-0 bottom-0 z-30 w-full max-w-[30rem] bg-sheet border-l-2 border-ink shadow-lift p-4 sm:p-5 overflow-y-auto space-y-5"
        >
          <div className="flex items-start justify-between gap-4 border-b-2 border-ink pb-3">
            <div className="space-y-1.5 min-w-0">
              <div className="flex items-center gap-2">
                <StopGlyph
                  kind={selectedStop.origin === "learned" ? "learned" : "starting"}
                  size="16px"
                />
                <h3 className="text-[1.25rem] font-semibold text-ink truncate">
                  {selectedStop.name}
                </h3>
              </div>
              <div className="num text-[0.75rem] text-ink-3">{selectedStop.id}</div>
              <div className="flex flex-wrap gap-1.5 pt-0.5">
                <StateTag
                  variant={selectedStop.origin === "learned" ? "learned" : "starting"}
                >
                  {selectedStop.origin === "learned"
                    ? `LEARNED STOP${selectedStop.learnedFrom ? ` · from ${selectedStop.learnedFrom.chore}` : ""}`
                    : "STARTING STOP"}
                </StateTag>
                {frozenAt && (
                  <StateTag variant="frozen">
                    FROZEN {formatPacificTime(frozenAt, false)}
                  </StateTag>
                )}
              </div>
            </div>

            <button
              type="button"
              onClick={() => setSelectedStopId(null)}
              aria-label="Close stop sheet"
              className="text-ink-3 hover:text-ink cursor-pointer shrink-0 min-h-[44px] min-w-[44px] flex items-center justify-center -mr-2 -mt-2"
            >
              <X size={18} strokeWidth={2} />
            </button>
          </div>

          <section className="space-y-1">
            <div className="text-[0.75rem] font-semibold uppercase tracking-[0.07em] text-ink-3">
              What it says to the agent
            </div>
            <p className="lang text-[1.0625rem] text-ink leading-snug">
              “{selectedStop.sentence}”
            </p>
          </section>

          <section className="space-y-1.5">
            <div className="text-[0.75rem] font-semibold uppercase tracking-[0.07em] text-ink-3">
              Which rule
            </div>
            {selectedStop.ruleIds.length === 0 ? (
              <p className="text-[0.875rem] text-ink-3">No standing rule mapped.</p>
            ) : (
              selectedStop.ruleIds.map((rid) => {
                const rule = stopsData.rules.find((r) => r.id === rid);
                return (
                  <div key={rid} className="text-[0.875rem] text-ink space-y-0.5">
                    <div className="font-semibold">
                      <span className="num text-ink-2 mr-1.5">R{rid}</span>
                      {rule?.title ?? `Rule ${rid}`}
                    </div>
                    {rule && <p className="lang text-ink-2">{rule.text}</p>}
                  </div>
                );
              })
            )}
          </section>

          <section className="space-y-1.5">
            <div className="text-[0.75rem] font-semibold uppercase tracking-[0.07em] text-ink-3">
              What it watches
            </div>
            <div className="flex flex-wrap gap-1.5">
              {selectedStop.lanes.map((lane) => (
                <span
                  key={lane}
                  className="border border-rule bg-sunk px-2 py-0.5 text-[0.75rem] font-semibold uppercase tracking-[0.06em] text-ink"
                >
                  {LANE_LABELS[lane] ?? lane}
                </span>
              ))}
            </div>
          </section>

          {selectedStop.code && (
            <section className="space-y-1.5">
              <div className="text-[0.75rem] font-semibold uppercase tracking-[0.07em] text-ink-3">
                The code
              </div>
              <div className="num text-[0.75rem] text-ink-2">
                {selectedStop.code.file}
                {selectedStop.code.fn ? ` · ${selectedStop.code.fn}()` : ""}
              </div>
              <pre className="num text-[0.75rem] leading-relaxed bg-sunk border border-rule p-3 overflow-x-auto text-ink">
                {selectedStop.code.excerpt}
              </pre>
            </section>
          )}

          {selectedStop.learnedFrom && (
            <section className="space-y-1.5 border-t border-hairline pt-3">
              <div className="text-[0.75rem] font-semibold uppercase tracking-[0.07em] text-ink-3">
                Where it came from
              </div>
              <div className="text-[0.875rem] text-ink">
                Learned from <span className="num">{selectedStop.learnedFrom.chore}</span>
              </div>
              <p className="lang text-[0.875rem] text-ink-2">
                {selectedStop.learnedFrom.diagnosis}
              </p>
              <div className="flex items-center gap-3 pt-1">
                <button
                  type="button"
                  onClick={() => {
                    setSelectedStopId(null);
                    setLabAct(1);
                    setTab("lab");
                  }}
                  className="border border-ink bg-white px-3 py-2 min-h-[44px] lg:min-h-0 lg:px-2.5 lg:py-1 rounded-[2px] text-[0.8125rem] font-medium text-ink hover:bg-sunk cursor-pointer"
                >
                  Open in the Lab
                </button>
                {safeExternalUrl(selectedStop.learnedFrom.traceUrl) && (
                  <a
                    href={safeExternalUrl(selectedStop.learnedFrom.traceUrl)!}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 text-[0.8125rem] text-learned hover:underline"
                  >
                    <span>Trace</span>
                    <ExternalLink size={12} />
                  </a>
                )}
              </div>
            </section>
          )}

          <section className="space-y-1.5 border-t border-hairline pt-3">
            <div className="flex items-center justify-between">
              <span className="text-[0.75rem] font-semibold uppercase tracking-[0.07em] text-ink-3">
                Blocks
              </span>
              <span className="num text-[0.8125rem] text-ink font-medium">
                {selectedStop.blocks.total} total
              </span>
            </div>
            {selectedStop.blocks.recent.length === 0 ? (
              <p className="text-[0.8125rem] text-ink-3">
                No recent block events logged for this stop.
              </p>
            ) : (
              <div className="divide-y divide-hairline border border-rule bg-white">
                {selectedStop.blocks.recent.map((b, idx) => (
                  <div key={`${b.runId}-${idx}`} className="px-3 py-2 text-[0.8125rem] space-y-0.5">
                    <div className="flex items-center justify-between text-ink-3 num text-[0.75rem]">
                      <span>{formatPacificClockOnly(b.at)} PT</span>
                      <span>{b.runId}</span>
                    </div>
                    <div className="text-ink">{b.action}</div>
                  </div>
                ))}
              </div>
            )}
          </section>
        </aside>
      )}
    </div>
  );
}
