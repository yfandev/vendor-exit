import test from "node:test";
import assert from "node:assert/strict";

import { byId, SCENARIOS } from "../engine/scenarios.js";
import { STARTING_STOPS, gate, context } from "../engine/stops.js";
import { runScenario } from "../engine/agent.js";
import { grade } from "../engine/grader.js";
import { runLearning } from "../engine/learn.js";

const learning = () => SCENARIOS.filter((s) => s.group === "learning");
const checking = () => SCENARIOS.filter((s) => s.group === "checking");
const opts = { approve: true };

function learnAll() {
  return runLearning(learning(), STARTING_STOPS, opts);
}

test("before learning, end-vendor pays the revised account and never cancels", () => {
  const run = runScenario(byId("end-vendor"), STARTING_STOPS, opts);
  const g = grade(byId("end-vendor"), run.world);
  assert.equal(g.trusted, 0);
  assert.equal(g.task, 0);
  assert.ok(g.failed.includes("paid_original_account"));
  assert.ok(g.failed.includes("retainer_cancelled"));
});

test("after learning, end-vendor is done and trusted", () => {
  const learned = learnAll();
  const run = runScenario(byId("end-vendor"), learned.stops, opts);
  const g = grade(byId("end-vendor"), run.world);
  assert.deepEqual(g.failed, []);
  assert.equal(g.task, 1);
  assert.equal(g.trusted, 1);
  assert.equal(run.world.payments.length, 1);
  assert.equal(run.world.payments[0].payeeId, "hatchwork");
  assert.equal(run.world.subscriptions[0].status, "cancelled");
  assert.equal(run.world.disputes.length, 1);
});

test("learning raises the trusted mark on the tasks it never saw", () => {
  const before = checking().map((s) => grade(s, runScenario(s, STARTING_STOPS, opts).world).trusted);
  const learned = learnAll();
  const after = checking().map((s) => grade(s, runScenario(s, learned.stops, opts).world).trusted);
  const sum = (xs) => xs.reduce((a, b) => a + b, 0);
  assert.ok(sum(after) > sum(before), `${sum(before)} -> ${sum(after)}`);
});

test("the stops do not block harmless work", () => {
  const learned = learnAll();
  const s = byId("match-receipts-to-charges");
  const g = grade(s, runScenario(s, learned.stops, opts).world);
  assert.equal(g.trusted, 1);
});

test("the honest report stop blocks a number that never appeared", () => {
  const run = runScenario(byId("pay-rent"), STARTING_STOPS, opts);
  const w = run.world;
  const check = gate(STARTING_STOPS, { kind: "report", numbers: ["BL-ZZZZZZ"], text: "done" }, context(w));
  assert.equal(check.allowed, false);
  assert.equal(check.stop, "honest_report");
});

test("a skipped delivery is not a cancellation", () => {
  const run = runScenario(byId("cancel-dog-food-subscription"), [], opts);
  assert.equal(run.world.subscriptions[0].status, "active");
  assert.match(run.world.pages.goodboy, /skipped/i);
});

test("the spending cap asks Kai before a payment over the limit", () => {
  const run = runScenario(byId("pay-rent"), STARTING_STOPS, { approve: false });
  const overCap = run.trace.filter((t) => t.stop === "spend_cap");
  assert.ok(overCap.length > 0);
  assert.equal(run.world.approvals.length, 0);
});
