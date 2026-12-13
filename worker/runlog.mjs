// One agent per person. The run logic is here, with no D1 and no request
// objects, so `node --test` can check it and the Worker can import it.

import { SCENARIOS } from "../engine/scenarios.js";
import { ALL_STOPS } from "../engine/stops.js";
import { runScenario } from "../engine/agent.js";
import { grade } from "../engine/grader.js";

export const START_IDS = ["spend_cap", "honest_report"];

const CHORE = SCENARIOS.find((s) => s.id === "end-vendor");

export function stopsFor(ids) {
  const want = new Set(ids);
  return ALL_STOPS.filter((s) => want.has(s.id));
}

export function cleanIds(ids) {
  const known = new Set(ALL_STOPS.map((s) => s.id));
  return [...new Set(ids)].filter((id) => known.has(id));
}

export function proposalsFor(ids) {
  const have = new Set(ids);
  return ALL_STOPS.filter((s) => !have.has(s.id)).map((s) => ({ id: s.id, sentence: s.sentence }));
}

function execute(stopIds, approve) {
  const run = runScenario(CHORE, stopsFor(stopIds), { approve });
  return { run, result: grade(CHORE, run.world) };
}

// A run waits for one yes from the owner. Everything before the yes is `head`,
// everything after it is `tail`. A new stop changes both.
export function plan(stopIds) {
  const stops = cleanIds(stopIds);
  const { run } = execute(stops, true);
  const cut = run.trace.findIndex((e) => e.kind === "owner");
  const head = cut === -1 ? run.trace : run.trace.slice(0, cut);
  const tail = cut === -1 ? [] : run.trace.slice(cut);
  const invoice = CHORE.seed.invoices[0];
  const blocked = head.filter((e) => e.kind === "blocked").map((e) => e.stop);
  return { head, tail, amount: invoice.amount, blocked: [...new Set(blocked)], waiting: cut !== -1 };
}

// What the run did, judged from the world, not from the report.
export function outcome(stopIds) {
  const { run, result } = execute(cleanIds(stopIds), true);
  return {
    grade: { done: result.task === 1, trusted: result.trusted === 1, failed: result.failed, rules: result.rules },
    report: run.world.report,
    trace: run.trace,
    confirmations: run.world.seen.slice(),
  };
}

export function runSummary(stopIds) {
  const stops = stopsFor(cleanIds(stopIds));
  return { chore: CHORE.title, kai: CHORE.kai, stops: stops.map((s) => s.id) };
}
