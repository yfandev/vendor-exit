import type { BenchSummary, Receipt, RunList, StopsResponse } from "../contracts/api";
import type { AgentEvent } from "../contracts/events";
import { parseAgentEvent } from "../contracts/guards";
import type { DataSource } from "./source";

const PRESENTER_TOKEN =
  (import.meta as unknown as { env?: Record<string, string | undefined> }).env
    ?.VITE_PRESENTER_TOKEN ?? "";

async function fetchJson<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, {
    ...init,
    headers: {
      "content-type": "application/json",
      ...(PRESENTER_TOKEN ? { "X-Presenter-Token": PRESENTER_TOKEN } : {}),
      ...(init?.headers ?? {}),
    },
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({ message: `HTTP ${res.status}` }));
    throw new Error(err.message || `Request failed: ${res.status}`);
  }
  return (await res.json()) as T;
}

export class LiveSource implements DataSource {
  public readonly source = "live" as const;

  public async listRuns(): Promise<RunList> {
    return fetchJson<RunList>("/api/runs");
  }

  public async startRun(command: string): Promise<{ runId: string; events: AgentEvent[] }> {
    const res = await fetchJson<{ runId: string; eventsUrl: string }>("/api/runs", {
      method: "POST",
      body: JSON.stringify({ command, channel: "console" }),
    });
    return { runId: res.runId, events: [] };
  }

  public subscribe(
    runId: string,
    onEvent: (e: AgentEvent) => void,
    onConnection: (c: "online" | "degraded") => void,
    onSkipped?: () => void,
  ): () => void {
    const es = new EventSource(`/api/runs/${encodeURIComponent(runId)}/events`);
    let lastActivity = Date.now();

    const checkTimer = window.setInterval(() => {
      if (Date.now() - lastActivity > 5000) {
        onConnection("degraded");
      }
    }, 1000);

    es.onopen = () => {
      lastActivity = Date.now();
      onConnection("online");
    };

    es.onmessage = (msg) => {
      lastActivity = Date.now();
      onConnection("online");
      try {
        const parsed = parseAgentEvent(JSON.parse(msg.data));
        if (parsed.status === "ok" && parsed.event) {
          onEvent(parsed.event);
        } else if (parsed.status === "invalid") {
          console.warn("Invalid live event dropped");
          onSkipped?.();
        }
      } catch {
        console.warn("Malformed JSON in event stream");
        onSkipped?.();
      }
    };

    es.onerror = () => {
      onConnection("degraded");
    };

    return () => {
      window.clearInterval(checkTimer);
      es.close();
    };
  }

  public async approve(
    runId: string,
    approvalId: string,
    decision: "approve" | "decline",
    via: "console" | "presenter",
    replyText?: string,
  ): Promise<void> {
    await fetchJson(`/api/runs/${encodeURIComponent(runId)}/approve`, {
      method: "POST",
      body: JSON.stringify({ approvalId, decision, via, replyText }),
    });
  }

  public async getStops(): Promise<StopsResponse> {
    return fetchJson<StopsResponse>("/api/stops");
  }

  public async getBench(): Promise<BenchSummary> {
    return fetchJson<BenchSummary>("/api/evals/bench");
  }

  public async getReceipt(runId: string): Promise<Receipt> {
    return fetchJson<Receipt>(`/api/runs/${encodeURIComponent(runId)}/receipt`);
  }
}

export const liveSource = new LiveSource();
