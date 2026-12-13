import type {
  ActionProposed,
  AgentEvent,
  ApprovalRequested,
  ApprovalResolved,
  BrowserFrame,
  BrowserInjectionDetected,
  Channel,
  ConfirmationCaptured,
  EvalScoreUpdated,
  ISODateTime,
  Lane,
  LearningStopProposed,
  ObservedFact,
  RunCompleted,
  RunStarted,
  Source,
  StopBlocked,
  VmStatus,
} from "../contracts/events";

export type Phase =
  | "idle"
  | "running"
  | "intercepted"
  | "awaiting_approval"
  | "resuming"
  | "completed";

export type ViewTab = "live" | "lab" | "ledger" | "receipt";

export interface ThreadMessage {
  id: string;
  from: "owner" | "agent" | "system";
  text: string;
  at: ISODateTime;
  channel: Channel | "presenter";
  approvalId?: string;
  status?: "waiting" | "approved" | "declined" | "expired";
  isReport?: boolean;
  confirmations?: string[];
  kind?: "normal" | "injection_notice";
}

export interface LaneState {
  last?: "allowed" | "blocked" | "held";
  blockedCount: number;
  line?: string;
  activeAction?: ActionProposed["payload"];
  lastBlock?: StopBlocked["payload"];
}

export interface TimelineMarker {
  seq: number;
  step: number;
  type: AgentEvent["type"];
  at: ISODateTime;
  label: string;
  outcome?: "allow" | "block" | "hold" | "confirm";
}

export interface AppState {
  source: Source;
  connection: "online" | "degraded";
  disconnectedAt?: ISODateTime;
  phase: Phase;
  lagSeconds: number;
  run?: RunStarted["payload"] & { runId: string; startedAt: ISODateTime };
  machine?: VmStatus["payload"]["machine"];
  browser?: VmStatus["payload"]["browser"];
  frame?: BrowserFrame["payload"];
  injections: BrowserInjectionDetected["payload"][];
  seen: ObservedFact[];
  thread: ThreadMessage[];
  actions: Record<string, ActionProposed["payload"]>;
  activeActionId?: string;
  lanes: Record<Lane, LaneState>;
  intercept?: { block: StopBlocked["payload"]; attempts: number };
  laneBlock?: { lane: Lane; block: StopBlocked["payload"] };
  approval?: {
    request: ApprovalRequested["payload"];
    resolution?: ApprovalResolved["payload"];
  };
  confirmations: ConfirmationCaptured["payload"][];
  proposals: Record<string, LearningStopProposed["payload"]>;
  scores: EvalScoreUpdated["payload"][];
  completed?: RunCompleted["payload"];
  timeline: TimelineMarker[];
  skippedEvents: number;
}

export function createEmptyLanes(): Record<Lane, LaneState> {
  return {
    pay: { blockedCount: 0 },
    cancel: { blockedCount: 0 },
    dispute: { blockedCount: 0 },
    checkout_forms: { blockedCount: 0 },
    report: { blockedCount: 0 },
  };
}

export function createInitialState(source: Source = "mirror"): AppState {
  return {
    source,
    connection: "online",
    phase: "idle",
    lagSeconds: 0,
    injections: [],
    seen: [],
    thread: [],
    actions: {},
    lanes: createEmptyLanes(),
    confirmations: [],
    proposals: {},
    scores: [],
    timeline: [],
    skippedEvents: 0,
  };
}
