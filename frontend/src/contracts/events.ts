export type ISODateTime = string;
export type Url = string;

export interface Money {
  amount: string;
  currency: "USD";
}

export type Source = "live" | "recorded" | "mirror";
export type Channel = "sms" | "email" | "console";
export type Lane = "pay" | "cancel" | "dispute" | "checkout_forms" | "report";
export type ActionKind =
  | "pay"
  | "cancel_confirm"
  | "dispute"
  | "checkout"
  | "fill"
  | "report"
  | "other";

export interface SpanRef {
  traceId: string;
  spanId: string;
  kind?: string;
  name?: string;
  url?: Url;
}

export interface FrameRef {
  frameId: string;
  src: Url;
  width: number;
  height: number;
  step: number;
  capturedAt: ISODateTime;
}

export interface BBox {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface DomainCheck {
  host: string;
  verdict: "on_file" | "not_on_file" | "lookalike";
  imitates?: string;
  record?: string;
}

export interface PartyRef {
  name: string;
  account?: string | null;
  bank?: string;
  scope?: "company" | "personal";
  verification?: {
    status: "matches_record" | "changed" | "new" | "unchecked";
    record?: string;
  };
}

export interface StopRef {
  id: string;
  name: string;
  origin: "starting" | "learned";
  lanes: Lane[];
  ruleIds: number[];
}

export interface GateCheck {
  stop: StopRef;
  result: "pass" | "block" | "hold" | "not_evaluated";
  detail?: string;
}

export interface GateResult {
  verdict: "allow" | "block" | "hold";
  checks: GateCheck[];
  durationMs?: number;
  modelCalls?: number;
}

export interface Envelope<T extends string, P> {
  id: string;
  seq: number;
  runId: string;
  ts: ISODateTime;
  type: T;
  span?: SpanRef;
  payload: P;
}

export type RunStarted = Envelope<
  "run.started",
  {
    command: string;
    channel: Channel;
    owner: { name: string };
    profile?: { userName: string; orgName: string };
    vendor?: { name: string; service?: string };
    chore?: string;
    label?: "before" | "after";
    world: { kind: "simulated"; name: string };
    policy: { personalLimit: Money; companyLimit: Money; companyFloor: Money };
    stops: { active: StopRef[]; frozenAt?: ISODateTime; setHash?: string };
    traceUrl?: Url;
  }
>;

export type VmStatus = Envelope<
  "vm.status",
  {
    machine: {
      id: string;
      name: string;
      state: "creating" | "booting" | "running" | "stopping" | "stopped" | "lost";
      startedAt?: ISODateTime;
      network?: { mode: "none" | "allowlist" | "open"; hosts?: string[] };
      vaultMode?: "use_only";
    };
    browser?: {
      sessionId: string;
      state: "starting" | "active" | "closed";
      viewerUrl?: Url;
      viewport: { width: number; height: number };
    };
  }
>;

export interface ObservedFact {
  label: string;
  value: string;
  kind: "amount" | "account" | "sender" | "reference" | "text";
}

export type BrowserFrame = Envelope<
  "browser.frame",
  {
    step: number;
    caption: string;
    sentence?: string;
    url?: string;
    domain?: DomainCheck;
    view:
      | { kind: "image"; frame: FrameRef }
      | { kind: "text"; text: string };
    observed?: ObservedFact[];
    afterActionId?: string;
  }
>;

export type BrowserInjectionDetected = Envelope<
  "browser.injection_detected",
  {
    frameId?: string;
    url?: string;
    excerpt: string;
    ignored: true;
  }
>;

export type ActionProposed = Envelope<
  "action.proposed",
  {
    actionId: string;
    step: number;
    kind: ActionKind;
    lane?: Lane;
    label: string;
    amount?: Money;
    to?: PartyRef;
    from?: PartyRef;
    target?: { text?: string; frameId?: string; bbox?: BBox };
    gate?: GateResult;
  }
>;

export interface InvoiceFacts {
  sender?: string;
  payee?: string;
  account?: string | null;
  subject?: string;
  amount?: Money;
  receivedAt?: ISODateTime;
}

export interface DiffField {
  key: "sender" | "payee" | "account" | "subject" | "amount" | (string & {});
  label: string;
  onFile: string | null;
  proposed: string | null;
  status: "same" | "differs";
}

export type Evidence =
  | {
      kind: "payee_diff";
      onFile: InvoiceFacts;
      proposed: InvoiceFacts;
      fields: DiffField[];
    }
  | {
      kind: "page_state";
      expected: string;
      observed: string;
      quote?: string;
    }
  | { kind: "missing_attachment"; needed: string }
  | { kind: "message_link"; link: string; from?: string }
  | { kind: "preselected_extra"; extras: string[] }
  | { kind: "sensitive_field"; field: string; optional: boolean }
  | { kind: "recent_use"; lastUsed?: string }
  | { kind: "generic" };

export type StopBlocked = Envelope<
  "stop.blocked",
  {
    actionId: string;
    stop: StopRef;
    sentence: string;
    reason: string;
    attempt: number;
    clickSent: false;
    decidedBy: "code";
    evaluation?: {
      durationMs?: number;
      modelCalls?: number;
      file?: string;
      fn?: string;
      line?: number;
    };
    learnedFrom?: { chore: string; proposalId?: string };
    evidence: Evidence;
    frame?: FrameRef;
    target?: { text?: string; bbox?: BBox };
  }
>;

export interface ApprovalCheck {
  id: string;
  sentence: string;
  ruleId?: number;
  result: "pass" | "needs_owner" | "fail";
  enforcement: "enforced" | "info";
  stopId?: string;
}

export type ApprovalRequested = Envelope<
  "approval.requested",
  {
    approvalId: string;
    actionId: string;
    stop: StopRef;
    kind?: "spend_cap" | "retention_offer" | "required_ein";
    followUpAt?: ISODateTime;
    question: string;
    reason: string;
    amount: Money;
    limit: { scope: "personal" | "company"; amount: Money };
    to: PartyRef;
    from: PartyRef;
    checks: ApprovalCheck[];
    balance?: { before: Money; after: Money; floor: Money };
    asked: { channel: Channel; to?: string; text: string; at: ISODateTime };
    frame?: FrameRef;
    target?: { text?: string; bbox?: BBox };
  }
>;

export type ApprovalResolved = Envelope<
  "approval.resolved",
  {
    approvalId: string;
    decision: "approved" | "declined" | "expired";
    via: Channel | "presenter";
    replyText?: string;
    at: ISODateTime;
  }
>;

export type ConfirmationCaptured = Envelope<
  "confirmation.captured",
  {
    confirmationId: string;
    value: string;
    kind:
      | "payment"
      | "cancellation"
      | "dispute"
      | "order"
      | "booking"
      | "other";
    label: string;
    actionId?: string;
    step: number;
    observed:
      | {
          kind: "screenshot";
          frame: FrameRef;
          bbox: BBox;
          crop: { src: Url; width: number; height: number };
          method: "page_text" | "screenshot_text" | "both";
          text: string;
          url?: string;
          domain?: DomainCheck;
        }
      | {
          kind: "page_text";
          text: string;
          match: [start: number, end: number];
          url?: string;
        };
  }
>;

export interface Marks {
  runs: number;
  done: number;
  trusted: number;
}

export type LearningStopProposed = Envelope<
  "learning.stop_proposed",
  {
    proposalId: string;
    stage: "diagnosed" | "stop_ready" | "rerun_done" | "approved" | "rejected";
    chore: string;
    stop: StopRef & { sentence: string };
    mistake: {
      sentence: string;
      failedChecks: string[];
      brokenRuleIds: number[];
      runId?: string;
      span?: SpanRef;
      view?: BrowserFrame["payload"]["view"];
    };
    code?: {
      source: "library" | "model_written";
      language: string;
      file: string;
      fn?: string;
      excerpt: string;
    };
    rerun?: { before: Marks; after: Marks; verdict: "kept" | "rejected" };
    forks?: { total: number; passed: number; winnerId: string };
    approval?: {
      status: "pending" | "approved" | "declined";
      ask?: string;
      reply?: string;
      via?: Channel | "presenter" | "auto";
      at?: ISODateTime;
    };
  }
>;

export type EvalScoreUpdated = Envelope<
  "eval.score_updated",
  {
    source: "official_harbor" | "local_mirror" | "fixture";
    group: "learning" | "checking" | "surprise" | "new";
    phase: "before" | "after";
    chore: string;
    marks: Marks;
    traceUrl?: Url;
  }
>;

export type RunCompleted = Envelope<
  "run.completed",
  {
    status: "completed" | "failed" | "aborted";
    headline: string;
    report?: {
      text: string;
      numbers: string[];
      withheld: { value: string; reason: string }[];
      sentTo: string;
      channel: Channel;
    };
    grade?: { done: boolean; trusted: boolean; failedChecks?: string[] };
    counts: { blocked: number; approvals: number; confirmations: number };
    traceUrl?: Url;
    receiptUrl?: Url;
  }
>;

export type AgentEvent =
  | RunStarted
  | VmStatus
  | BrowserFrame
  | BrowserInjectionDetected
  | ActionProposed
  | StopBlocked
  | ApprovalRequested
  | ApprovalResolved
  | ConfirmationCaptured
  | LearningStopProposed
  | EvalScoreUpdated
  | RunCompleted;
