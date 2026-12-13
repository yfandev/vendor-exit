import type { ConfirmationCaptured, Lane } from "../contracts/events";
import type { AppState } from "./state";

export const LANE_ORDER: { id: Lane; label: string }[] = [
  { id: "pay", label: "PAY" },
  { id: "cancel", label: "CANCEL" },
  { id: "dispute", label: "DISPUTE" },
  { id: "checkout_forms", label: "CHECKOUT & FORMS" },
  { id: "report", label: "REPORT" },
];

export function selectActiveStops(state: AppState) {
  return state.run?.stops.active ?? [];
}

export function selectStopsByLane(state: AppState, lane: Lane) {
  return selectActiveStops(state).filter((s) => s.lanes.includes(lane));
}

export function selectConfirmationByValue(
  state: AppState,
  value: string,
): ConfirmationCaptured["payload"] | undefined {
  return state.confirmations.find((c) => c.value === value);
}

export function selectFocalLabel(state: AppState): string {
  switch (state.phase) {
    case "idle":
      return "Command";
    case "running":
    case "resuming":
      return "Machine frame";
    case "intercepted":
      return "Glyph diff";
    case "awaiting_approval":
      return "Approval amount";
    case "completed":
      return "Completion strip";
  }
}

export function selectRunDurationMs(state: AppState, nowMs: number): number {
  if (!state.run?.startedAt) return 0;
  const start = Date.parse(state.run.startedAt);
  if (Number.isNaN(start)) return 0;
  if (state.phase === "completed" && state.timeline.length > 0) {
    const last = Date.parse(state.timeline[state.timeline.length - 1].at);
    return Number.isNaN(last) ? 0 : Math.max(0, last - start);
  }
  return Math.max(0, nowMs - start);
}
