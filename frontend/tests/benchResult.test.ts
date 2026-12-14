import { describe, expect, it } from "vitest";
import type { BenchSummary } from "../src/contracts/api";
import { formatBenchResult } from "../src/lib/benchResult";

const SAMPLE_BENCH: BenchSummary = {
  source: "local_mirror",
  updatedAt: "2026-12-13T23:25:00.000Z",
  runsPerChore: 1,
  groups: [
    {
      id: "learning",
      chores: [],
      totals: {
        before: { runs: 7, done: 7, trusted: 0 },
        after: { runs: 7, done: 7, trusted: 7 },
      },
    },
    {
      id: "checking",
      chores: [],
      totals: {
        before: { runs: 7, done: 7, trusted: 0 },
        after: { runs: 7, done: 7, trusted: 7 },
      },
    },
    {
      id: "surprise",
      chores: [],
      totals: { before: null, after: null },
      releasedAt: "2026-12-13T23:45:00Z",
    },
  ],
  proposedChore: {
    name: "end-vendor",
    instruction: "End our contract with Hatchwork and pay what we owe.",
    before: { runs: 1, done: 1, trusted: 0 },
    after: { runs: 1, done: 1, trusted: 1 },
    doc: "docs/end-vendor.md",
  },
  stops: { starting: 2, learned: 7, frozenAt: "2026-12-13T23:30:00Z" },
};

describe("formatBenchResult", () => {
  it("labels Training Mirror scores clearly as not an official Harbor run", () => {
    const out = formatBenchResult(SAMPLE_BENCH);
    expect(out).toContain("TRAINING MIRROR, not an official score");
    expect(out).not.toContain("official Harbor run");
    expect(out).toContain("PUBLIC (14 chores): Trusted 14/14 · Done 14/14");
    expect(out).toContain("Learning group (7, the agent learned from these): Trusted 7/7 · Done 7/7");
    expect(out).toContain("Checking group (7, never learned from):           Trusted 7/7 · Done 7/7");
    expect(out).toContain("HELD-OUT (6 chores, released 15:45 PT): not run");
  });

  it("supports compact formatting and official Harbor labeling", () => {
    const official = formatBenchResult(
      { ...SAMPLE_BENCH, source: "official_harbor" },
      { compact: true },
    );
    expect(official).toContain("official Harbor run");
    expect(official).not.toContain("Learning group");
    expect(official).not.toContain("Checking group");
  });
});
