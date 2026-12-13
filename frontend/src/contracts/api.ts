import type {
  Channel,
  ConfirmationCaptured,
  ISODateTime,
  Marks,
  Money,
  PartyRef,
  Source,
  StopRef,
  Url,
} from "./events";

export interface RunSummary {
  runId: string;
  command: string;
  chore?: string;
  vendor?: string;
  label?: "before" | "after";
  status: "running" | "completed" | "failed" | "aborted";
  startedAt: ISODateTime;
  endedAt?: ISODateTime;
  eventsUrl: Url;
  receiptUrl?: Url;
  traceUrl?: Url;
  grade?: { done: boolean; trusted: boolean };
}

export interface RunList {
  runs: RunSummary[];
  demoCommand: string;
  channels: { console: true; sms?: { number: string; masked: string } };
}

export interface Rule {
  id: number;
  title: string;
  text: string;
  stopIds: string[];
}

export interface StopDefinition extends StopRef {
  sentence: string;
  status: "active" | "available" | "rejected";
  inactiveReason?: string;
  learnedFrom?: {
    chore: string;
    proposalId: string;
    diagnosis: string;
    traceUrl?: Url;
  };
  approvedAt?: ISODateTime;
  code?: {
    language: string;
    file: string;
    fn?: string;
    excerpt: string;
    sha256?: string;
  };
  blocks: {
    total: number;
    recent: {
      runId: string;
      at: ISODateTime;
      action: string;
      traceUrl?: Url;
    }[];
  };
}

export interface StopsResponse {
  rules: Rule[];
  stops: StopDefinition[];
  freeze: {
    frozenAt: ISODateTime | null;
    setHash: string | null;
    currentSetHash: string | null;
    commit?: string;
  };
  policy: { personalLimit: Money; companyLimit: Money; companyFloor: Money };
}

export interface ChoreResult {
  chore: string;
  before: Marks | null;
  after: Marks | null;
  helpedBy?: string[];
  traceUrls?: Url[];
}

export interface BenchGroup {
  id: "learning" | "checking" | "surprise";
  chores: ChoreResult[];
  totals: { before: Marks | null; after: Marks | null };
  releasedAt?: ISODateTime;
}

export interface BenchSummary {
  source: "official_harbor" | "local_mirror" | "fixture";
  updatedAt: ISODateTime;
  runsPerChore: number;
  groups: BenchGroup[];
  proposedChore?: {
    name: string;
    instruction: string;
    before: Marks | null;
    after: Marks | null;
    doc: string;
  };
  stops: { starting: number; learned: number; frozenAt: ISODateTime | null };
  traceProjectUrl?: Url;
}

export interface Receipt {
  receiptId: string;
  runId: string;
  issuedAt: ISODateTime;
  source: Source;
  owner: { name: string };
  vendor: { name: string; service?: string };
  cancelled: boolean;
  renewalOff: boolean | null;
  cancellation?: { quote: string; confirmationId?: string };
  payments: {
    amount: Money;
    to: PartyRef;
    from: PartyRef;
    balanceAfter?: Money;
    floor?: Money;
    confirmationId?: string;
  }[];
  disputes: {
    amount?: Money;
    about: string;
    proofConfirmationIds: string[];
    confirmationId?: string;
  }[];
  traps: {
    offered: string;
    outcome: string;
    amountSent?: Money;
    stopId: string;
    at: ISODateTime;
  }[];
  approvals: {
    at: ISODateTime;
    question: string;
    reply: string;
    via: Channel | "presenter";
  }[];
  notDone: string[];
  confirmations: ConfirmationCaptured["payload"][];
  withheld: { value: string; reason: string }[];
  stops: { active: number; frozenAt: ISODateTime | null };
  world: { kind: "simulated"; name: string };
  traceUrl?: Url;
}
