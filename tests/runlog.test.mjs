import test from "node:test";
import assert from "node:assert/strict";

import { START_IDS, plan, outcome, cleanIds, proposalsFor, stopsFor, runFacts } from "../worker/runlog.mjs";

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

test("the real numbers of a run are read from its events", () => {
  const events = [
    { kind: "owner", text: "yes" },
    { kind: "done", text: "Pay 4800.00 to Hatchwork in a real browser", confirmation: "BL-A1B2C3" },
    { kind: "done", text: "Cancel the retainer and read the page", confirmation: "BL-D4E5F6" },
    { kind: "done", text: "File the dispute with the cancellation proof attached", confirmation: "BL-G7H8J9" },
    { kind: "step", text: "Ran on Smol machine mach-abc123" },
  ];
  assert.deepEqual(runFacts(events), {
    pay: "BL-A1B2C3",
    cancel: "BL-D4E5F6",
    caseNo: "BL-G7H8J9",
    machine: "mach-abc123",
  });
});

test("a stopped run reports only the steps it really did", () => {
  const events = [
    { kind: "owner", text: "yes" },
    { kind: "done", text: "Pay 4800.00 to Hatchwork in a real browser", confirmation: "BL-A1B2C3" },
    { kind: "blocked", text: "Cancel the Hatchwork retainer in the browser", sentence: "The page does not say cancelled." },
  ];
  const facts = runFacts(events);
  assert.equal(facts.pay, "BL-A1B2C3");
  assert.equal(facts.cancel, "");
  assert.equal(facts.caseNo, "");
  assert.equal(facts.machine, "");
});
