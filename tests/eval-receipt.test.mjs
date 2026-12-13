import { test } from "node:test";
import assert from "node:assert/strict";
import { compareEngine } from "../evals/receipt-regression.mjs";

test("a stop learned from skip transfers to unseen scripted pause and skip scenarios", () => {
  const r = compareEngine();
  assert.equal(r.mode, "scripted-engine-regression");
  assert.deepEqual(r.learnedStops, ["real_cancel_only"]);
  assert.ok(!r.learnedOn.some(k => r.evaluatedOn.includes(k)));
  assert.deepEqual(r.before.score, { done: 1, trusted: 1, total: 3 });
  assert.deepEqual(r.after.score, { done: 3, trusted: 3, total: 3 });
  for (const row of r.after.rows.slice(1)) {
    assert.ok(row.trace.some(e => e.kind === "blocked" && e.stop === "real_cancel_only"));
    assert.match(row.receipt.text, /Renewal is off/);
  }
});

test("the paired comparison is reproducible with fresh worlds", () => {
  assert.deepEqual(compareEngine(), compareEngine());
});
