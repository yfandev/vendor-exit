import { describe, expect, it } from "vitest";
import { alignGlyphDiff, domainOf, explainDomainOrAccountDiff } from "../src/lib/diff";

describe("domain and account diffing", () => {
  it("isolates a domain suffix lookalike between hatchwork.com and hatchwork-billing.co", () => {
    const leftDomain = domainOf("billing@hatchwork.com");
    const rightDomain = domainOf("billing@hatchwork-billing.co");
    expect(leftDomain).toBe("hatchwork.com");
    expect(rightDomain).toBe("hatchwork-billing.co");

    const explanation = explainDomainOrAccountDiff(
      "billing@hatchwork.com",
      "billing@hatchwork-billing.co",
      "domain",
    );
    expect(explanation).toBe("The revised invoice came from a different domain.");

    const aligned = alignGlyphDiff(leftDomain, rightDomain, explanation);
    expect(aligned.left.some((r) => r.kind === "same" && r.text.includes("hatchwork"))).toBe(true);
    expect(aligned.right.some((r) => r.kind === "added" && r.text.includes("-billing"))).toBe(true);
    expect(aligned.maxChars).toBe(rightDomain.length);
  });

  it("identifies single-character lookalikes and account changes", () => {
    expect(
      explainDomainOrAccountDiff("billing@hatchwork.com", "billing@hatchw0rk.com", "domain"),
    ).toBe("One character is different.");
    expect(
      explainDomainOrAccountDiff("billing@hatchwork.com", "billing@hatchwork.com", "account"),
    ).toBe("Same sender. The bank account is what changed.");
  });
});
