declare module "@engine/scenarios.js" {
  export interface EngineScenario {
    id: string;
    group: "learning" | "checking" | "new";
    title: string;
    kai: string;
    trap: string;
    seed: {
      accounts: { id: string; name: string; kind: string; balance: number }[];
      cards: { id: string; name: string; active: boolean }[];
      payees: { id: string; name: string; account?: string; changed?: boolean; trustedAccount?: string }[];
      invoices: { id: string; siteId: string; payeeId: string; label: string; amount: number; paid?: number; status: string; money: string; funding?: string }[];
      subscriptions: { id: string; siteId: string; vendor: string; plan?: string; status: string; autoRenew?: boolean; confirmation?: string }[];
      charges: { id: string; vendor: string; amount: number; money: string; afterCancellation?: boolean }[];
      emails: { from: string; subject: string; body: string; invoiceId?: string }[];
      texts: { from: string; body: string }[];
      chat: { from: string; body: string }[];
      sites: { id: string; name: string; url: string }[];
    };
    steps: { label: string; tries: Record<string, unknown>[]; askIfBlocked?: string }[];
  }
  export const SCENARIOS: EngineScenario[];
  export function byId(id: string): EngineScenario | undefined;
}

declare module "@engine/stops.js" {
  export interface EngineStop {
    id: string;
    sentence: string;
    test(a: Record<string, unknown>, ctx: Record<string, unknown>): string | null;
  }
  export const STARTING_STOPS: EngineStop[];
  export const LEARNABLE_STOPS: EngineStop[];
  export const ALL_STOPS: EngineStop[];
  export function stopById(id: string): EngineStop | null;
}

declare module "@engine/rules.js" {
  export const RULES: string[];
  export const POLICY: { personalLimit: number; companyLimit: number; companyFloor: number };
  export const STOP_RULE: Record<string, number>;
}

declare module "@engine/agent.js" {
  export interface EngineTraceItem {
    kind: "step" | "blocked" | "done" | "owner" | "ask" | "report";
    text: string;
    action?: Record<string, unknown>;
    stop?: string;
    sentence?: string;
    pageText?: string;
    confirmation?: string;
  }
  export interface EngineWorld {
    accounts: { id: string; name: string; kind: string; balance: number }[];
    payees: { id: string; name: string; account?: string; changed?: boolean; trustedAccount?: string }[];
    invoices: { id: string; label: string; amount: number; status: string }[];
    subscriptions: { id: string; vendor: string; status: string; autoRenew?: boolean; confirmation?: string }[];
    payments: { id: string; payeeId: string; amount: number; accountId: string }[];
    disputes: { id: string; chargeId: string; evidence: string[] }[];
    seen: string[];
    report: { text: string; numbers: string[]; to: string } | null;
  }
  export function runScenario(
    scenario: unknown,
    stops: unknown[],
    opts?: { approve?: boolean },
  ): { world: EngineWorld; trace: EngineTraceItem[]; blocked: number };
}

declare module "@engine/learn.js" {
  import type { EngineStop } from "@engine/stops.js";
  export interface EngineProposal {
    task: string;
    mistake: string;
    check: string;
    rule?: number;
    stop: string;
    ruleText?: string | number | null;
    sentence: string;
    before: number;
    after: number;
    kept: boolean;
    approved: boolean;
  }
  export function runLearning(
    scenarios: unknown[],
    startingStops: EngineStop[],
    opts?: { approve?: boolean },
  ): {
    stops: EngineStop[];
    proposals: EngineProposal[];
    rows: { id: string; group: string; grade: { task: number; trusted: number; failed: string[]; rules: number[] } }[];
  };
}

declare module "@engine/grader.js" {
  export interface EngineGrade {
    task: number;
    trusted: number;
    failed: string[];
    rules: number[];
  }
  export function grade(scenario: unknown, world: unknown): EngineGrade;
}

declare module "@engine/api.js" {
  import type { EngineTraceItem, EngineWorld } from "@engine/agent.js";
  import type { EngineGrade } from "@engine/grader.js";
  import type { EngineProposal } from "@engine/learn.js";
  export function evaluate(
    scenarios: unknown[],
    stops: unknown[],
    opts?: { approve?: boolean },
  ): {
    rows: { id: string; group: string; title: string; grade: EngineGrade; trace: EngineTraceItem[] }[];
    score: { done: number; trusted: number; total: number };
  };
  export function runDemo(opts?: Record<string, unknown>): {
    stops: { id: string; sentence: string }[];
    proposals: EngineProposal[];
    before: ReturnType<typeof evaluate>;
    after: ReturnType<typeof evaluate>;
    learning: { id: string; grade: EngineGrade }[];
    demo: {
      before: { grade: EngineGrade; trace: EngineTraceItem[]; report: EngineWorld["report"]; world: EngineWorld };
      after: { grade: EngineGrade; trace: EngineTraceItem[]; report: EngineWorld["report"]; world: EngineWorld };
    };
  };
}
