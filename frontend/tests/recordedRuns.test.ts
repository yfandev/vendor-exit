import { existsSync, openSync, readSync, closeSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { ALL_RECORDED_RUNS, RECORDED_RUNS } from "../src/data/recordedRuns";

describe("recorded Notte backup runs", () => {
  it("exposes valid MP4 assets with real Notte session IDs and truthful scope labels", () => {
    expect(ALL_RECORDED_RUNS).toHaveLength(2);
    expect(RECORDED_RUNS.hatchwork.confirmation).toMatch(/^BL-[A-Z0-9]{6}$/);
    expect(RECORDED_RUNS.hatchwork.scopeLabel).toMatch(/test portal/i);
    expect(RECORDED_RUNS.grok.scopeLabel).toMatch(/simulated billing/i);

    for (const run of ALL_RECORDED_RUNS) {
      expect(run.sessionId).toMatch(/^[0-9a-f-]{36}$/i);
      expect(run.src).toMatch(/^\/replays\/[a-z0-9-]+\.mp4$/);
      expect(run.poster).toMatch(/^\/replays\/[a-z0-9-]+\.jpg$/);
      expect(run.startAtSeconds).toBeGreaterThan(0);
      const assetPath = resolve(process.cwd(), "public", run.src.slice(1));
      expect(existsSync(assetPath)).toBe(true);
      const posterPath = resolve(process.cwd(), "public", run.poster.slice(1));
      expect(existsSync(posterPath)).toBe(true);
      const buf = Buffer.alloc(8);
      const fd = openSync(assetPath, "r");
      try {
        readSync(fd, buf, 0, 8, 0);
      } finally {
        closeSync(fd);
      }
      expect(buf.subarray(4, 8).toString("ascii")).toBe("ftyp");
    }
  });
});
