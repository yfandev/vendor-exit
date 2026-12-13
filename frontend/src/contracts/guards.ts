import type { AgentEvent } from "../contracts/events";

const KNOWN_TYPES = new Set<string>([
  "run.started",
  "vm.status",
  "browser.frame",
  "browser.injection_detected",
  "action.proposed",
  "stop.blocked",
  "approval.requested",
  "approval.resolved",
  "confirmation.captured",
  "learning.stop_proposed",
  "eval.score_updated",
  "run.completed",
]);

function isRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === "object" && v !== null && !Array.isArray(v);
}

export function isKnownEventType(type: unknown): type is AgentEvent["type"] {
  return typeof type === "string" && KNOWN_TYPES.has(type);
}

export function parseAgentEvent(raw: unknown): {
  status: "ok" | "unknown" | "invalid";
  event?: AgentEvent;
} {
  if (!isRecord(raw)) return { status: "invalid" };
  if (typeof raw.type !== "string") return { status: "invalid" };
  if (!KNOWN_TYPES.has(raw.type)) return { status: "unknown" };
  if (
    typeof raw.id !== "string" ||
    typeof raw.seq !== "number" ||
    typeof raw.runId !== "string" ||
    typeof raw.ts !== "string" ||
    !isRecord(raw.payload)
  ) {
    return { status: "invalid" };
  }
  const p = raw.payload;
  switch (raw.type) {
    case "run.started":
      if (typeof p.command !== "string" || !isRecord(p.policy) || !isRecord(p.stops)) {
        return { status: "invalid" };
      }
      break;
    case "vm.status":
      if (!isRecord(p.machine)) return { status: "invalid" };
      break;
    case "browser.frame":
      if (typeof p.step !== "number" || typeof p.caption !== "string" || !isRecord(p.view)) {
        return { status: "invalid" };
      }
      break;
    case "browser.injection_detected":
      if (typeof p.excerpt !== "string") return { status: "invalid" };
      break;
    case "action.proposed":
      if (typeof p.actionId !== "string" || typeof p.label !== "string" || typeof p.kind !== "string") {
        return { status: "invalid" };
      }
      break;
    case "stop.blocked":
      if (
        typeof p.actionId !== "string" ||
        !isRecord(p.stop) ||
        typeof p.sentence !== "string" ||
        typeof p.reason !== "string"
      ) {
        return { status: "invalid" };
      }
      break;
    case "approval.requested":
      if (
        typeof p.approvalId !== "string" ||
        typeof p.question !== "string" ||
        !isRecord(p.amount)
      ) {
        return { status: "invalid" };
      }
      break;
    case "approval.resolved":
      if (typeof p.approvalId !== "string" || typeof p.decision !== "string") {
        return { status: "invalid" };
      }
      break;
    case "confirmation.captured":
      if (
        typeof p.confirmationId !== "string" ||
        typeof p.value !== "string" ||
        !isRecord(p.observed)
      ) {
        return { status: "invalid" };
      }
      break;
    case "learning.stop_proposed":
      if (typeof p.proposalId !== "string" || !isRecord(p.stop) || !isRecord(p.mistake)) {
        return { status: "invalid" };
      }
      break;
    case "eval.score_updated":
      if (typeof p.chore !== "string" || !isRecord(p.marks)) return { status: "invalid" };
      break;
    case "run.completed":
      if (typeof p.status !== "string" || typeof p.headline !== "string") {
        return { status: "invalid" };
      }
      break;
  }
  return { status: "ok", event: raw as unknown as AgentEvent };
}
