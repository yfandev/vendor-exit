export type RecordedRunId = "hatchwork" | "grok";

export interface RecordedRun {
  id: RecordedRunId;
  title: string;
  src: string;
  poster: string;
  startAtSeconds: number;
  sessionId: string;
  recordedAt: string;
  durationLabel: string;
  confirmation: string;
  scopeLabel: string;
  summary: string;
}

export const RECORDED_RUNS: Record<RecordedRunId, RecordedRun> = {
  hatchwork: {
    id: "hatchwork",
    title: "Hatchwork live portal cancellation",
    src: "/replays/hatchwork-cancel-notte.mp4",
    poster: "/replays/hatchwork-cancel-poster.jpg",
    startAtSeconds: 7,
    sessionId: "b981c00e-d2f4-436d-b3c7-31fb039d8f0d",
    recordedAt: "13 Dec 2026, 16:48 PT",
    durationLabel: "20s",
    confirmation: "BL-1XEEY4",
    scopeLabel: "Real Notte browser on ve.freebuff.site/hatchwork/account/retainer (test portal)",
    summary:
      "Opens the live Hatchwork Studio retainer page, clicks Cancel retainer and Confirm cancellation, and verifies confirmation BL-1XEEY4.",
  },
  grok: {
    id: "grok",
    title: "Grok & Hatchwork walkthrough",
    src: "/replays/grok-cancel-notte.mp4",
    poster: "/replays/grok-cancel-poster.jpg",
    startAtSeconds: 9,
    sessionId: "c7eedfdb-65e0-4c66-b2e5-281ce0b5a8dd",
    recordedAt: "13 Dec 2026, 16:35 PT",
    durationLabel: "44s",
    confirmation: "BL-EHYVJU, BL-FZ4P8T, BL-P2JCK6",
    scopeLabel: "Real Notte browser on Training Mirror walkthrough (simulated billing)",
    summary:
      "Shows the Cursor (Grok) vendor allowlist block, owner opt-in, Cursor Pro Plus cancellation review, and Hatchwork fraud intercept and receipt.",
  },
};

export const ALL_RECORDED_RUNS: readonly RecordedRun[] = [
  RECORDED_RUNS.hatchwork,
  RECORDED_RUNS.grok,
];
