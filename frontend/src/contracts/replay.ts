import type { AgentEvent, ISODateTime, Url } from "./events";
import type { BenchSummary, Receipt, RunSummary, StopsResponse } from "./api";

export interface ReplayIndex {
  default: string;
  pairs: { id: string; before: string; after: string }[];
}

export interface ReplayBundle {
  schema: "vendor-exit.replay/1";
  recorded: { at: ISODateTime; from: "live" | "fixture"; note?: string };
  run: RunSummary;
  events: AgentEvent[];
  anchors: { id: string; label: string; seq: number }[];
  stops: StopsResponse;
  bench?: BenchSummary;
  receipt?: Receipt;
}

export type ReplayAssetUrl = Url;
