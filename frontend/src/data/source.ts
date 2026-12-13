import type { BenchSummary, Receipt, RunList, StopsResponse } from "../contracts/api";
import type { AgentEvent, Source } from "../contracts/events";
import type { ReplayBundle, ReplayIndex } from "../contracts/replay";

export interface DataSource {
  readonly source: Source;
  readonly unavailableReason?: string;
  listRuns(): Promise<RunList>;
  startRun(command: string): Promise<{ runId: string; events: AgentEvent[] }>;
  subscribe(
    runId: string,
    onEvent: (e: AgentEvent) => void,
    onConnection: (c: "online" | "degraded") => void,
  ): () => void;
  approve(
    runId: string,
    approvalId: string,
    decision: "approve" | "decline",
    via: "console" | "presenter",
    replyText?: string,
  ): Promise<void>;
  getStops(): Promise<StopsResponse>;
  getBench(): Promise<BenchSummary>;
  getReceipt(runId: string): Promise<Receipt>;
  getReplayPairs?(): Promise<{ id: string; before: ReplayBundle; after: ReplayBundle }[]>;
  getReplayIndex?(): Promise<ReplayIndex>;
}
