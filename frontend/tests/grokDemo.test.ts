import { describe, expect, it } from "vitest";
import { advanceGrokDemo } from "../src/views/live/GrokDemo";

describe("The sample Cursor allowlist", () => {
  it("requires a blocked attempt, opt-in, and review before cancellation", () => {
    expect(advanceGrokDemo("intro", "start")).toBe("request");
    expect(advanceGrokDemo("request", "allow")).toBe("request");
    expect(advanceGrokDemo("request", "find")).toBe("request");
    expect(advanceGrokDemo("request", "request")).toBe("blocked");
    expect(advanceGrokDemo("blocked", "find")).toBe("blocked");
    expect(advanceGrokDemo("blocked", "confirm")).toBe("blocked");
    expect(advanceGrokDemo("blocked", "allow")).toBe("allowed");
    expect(advanceGrokDemo("allowed", "confirm")).toBe("allowed");
    expect(advanceGrokDemo("allowed", "find")).toBe("review");
    expect(advanceGrokDemo("review", "confirm")).toBe("completed");
  });

  it("keeps the completed history on repeated or stale actions", () => {
    expect(advanceGrokDemo("review", "find")).toBe("review");
    expect(advanceGrokDemo("completed", "confirm")).toBe("completed");
    expect(advanceGrokDemo("completed", "request")).toBe("completed");
  });
});
