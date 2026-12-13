import type { BenchSummary, Receipt, RunList, StopsResponse } from "../contracts/api";
import type { AgentEvent } from "../contracts/events";
import type { ReplayBundle, ReplayIndex } from "../contracts/replay";
import type { DataSource } from "./source";

export class ReplaySource implements DataSource {
  public readonly source = "recorded" as const;
  private index: ReplayIndex | null = null;
  private bundles = new Map<string, ReplayBundle>();

  public async probe(): Promise<boolean> {
    try {
      const res = await fetch("./replays/index.json");
      if (!res.ok) {
        await res.body?.cancel().catch(() => {});
        return false;
      }
      const idx = (await res.json()) as ReplayIndex;
      this.index = idx;
      return Boolean(idx.default);
    } catch {
      return false;
    }
  }

  private async loadBundle(id: string): Promise<ReplayBundle> {
    const cached = this.bundles.get(id);
    if (cached) return cached;
    const res = await fetch(`./replays/${encodeURIComponent(id)}/bundle.json`);
    if (!res.ok) {
      await res.body?.cancel().catch(() => {});
      throw new Error(`No recorded bundle for ${id}`);
    }
    const b = (await res.json()) as ReplayBundle;
    this.bundles.set(id, b);
    return b;
  }

  public async listRuns(): Promise<RunList> {
    if (!this.index) await this.probe();
    const b = await this.loadBundle(this.index?.default ?? "hatchwork-after");
    return {
      runs: [b.run],
      demoCommand: b.run.command,
      channels: { console: true },
    };
  }

  public async startRun(): Promise<{ runId: string; events: AgentEvent[] }> {
    if (!this.index) await this.probe();
    const b = await this.loadBundle(this.index?.default ?? "hatchwork-after");
    return { runId: b.run.runId, events: b.events };
  }

  public subscribe(
    runId: string,
    onEvent: (e: AgentEvent) => void,
    onConnection: (c: "online" | "degraded") => void,
  ): () => void {
    onConnection("online");
    const target = [...this.bundles.values()].find((b) => b.run.runId === runId);
    if (target) {
      for (const ev of target.events) onEvent(ev);
    }
    return () => {};
  }

  public async approve(): Promise<void> {
    // Recorded bundles carry their recorded approval resolution.
  }

  public async getStops(): Promise<StopsResponse> {
    const b = await this.loadBundle(this.index?.default ?? "hatchwork-after");
    return b.stops;
  }

  public async getBench(): Promise<BenchSummary> {
    const b = await this.loadBundle(this.index?.default ?? "hatchwork-after");
    if (!b.bench) throw new Error("No bench summary in bundle");
    return b.bench;
  }

  public async getReceipt(): Promise<Receipt> {
    const b = await this.loadBundle(this.index?.default ?? "hatchwork-after");
    if (!b.receipt) throw new Error("No receipt in bundle");
    return b.receipt;
  }

  public async getReplayPairs() {
    if (!this.index) await this.probe();
    if (!this.index?.pairs?.length) return [];
    return Promise.all(
      this.index.pairs.map(async (p) => ({
        id: p.id,
        before: await this.loadBundle(p.before),
        after: await this.loadBundle(p.after),
      })),
    );
  }
}

export const replaySource = new ReplaySource();
