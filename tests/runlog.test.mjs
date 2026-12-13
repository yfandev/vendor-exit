import test from "node:test";
import assert from "node:assert/strict";

import { START_IDS, plan, outcome, cleanIds, proposalsFor, stopsFor } from "../worker/runlog.mjs";

test("a new agent starts with two stops", () => {
  assert.deepEqual(stopsFor(START_IDS).map((s) => s.id), ["spend_cap", "honest_report"]);
});

test("the run stops for one yes before money moves", () => {
  const run = plan(START_IDS);
  assert.equal(run.waiting, true);
  assert.equal(run.amount, 4800);
  assert.equal(run.head.at(-1).kind, "blocked");
  assert.ok(run.tail.some((e) => e.kind === "owner"));
});

test("a new agent pays the revised account and is not trusted", () => {
  const out = outcome(START_IDS);
  assert.equal(out.grade.trusted, false);
});

test("keeping the bank stop makes the same agent trusted", () => {
  const out = outcome([...START_IDS, "changed_bank_details", "real_cancel_only", "proof_before_dispute"]);
  assert.equal(out.grade.trusted, true);
});

test("unknown stop ids are dropped", () => {
  assert.deepEqual(cleanIds(["spend_cap", "spend_cap", "not_a_stop"]), ["spend_cap"]);
});

test("proposals leave out the stops the agent has", () => {
  const list = proposalsFor(START_IDS).map((p) => p.id);
  assert.ok(!list.includes("spend_cap"));
  assert.ok(list.includes("changed_bank_details"));
});
