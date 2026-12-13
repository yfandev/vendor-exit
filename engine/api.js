// One entry point for the page, the evaluation and the tests.

import { SCENARIOS } from "./scenarios.js";
import { STARTING_STOPS } from "./stops.js";
import { runScenario } from "./agent.js";
import { grade, summarise } from "./grader.js";
import { runLearning } from "./learn.js";

export function evaluate(scenarios, stops, opts = {}) {
  const rows = scenarios.map((s) => {
    const run = runScenario(s, stops, opts);
    return { id: s.id, group: s.group, title: s.title, grade: grade(s, run.world), trace: run.trace };
  });
  return { rows, score: summarise(rows) };
}

const learning = () => SCENARIOS.filter((s) => s.group === "learning");
const checking = () => SCENARIOS.filter((s) => s.group === "checking");
const endVendor = () => SCENARIOS.find((s) => s.id === "end-vendor");

export function runDemo(opts = {}) {
  const learned = runLearning(learning(), STARTING_STOPS, { approve: true });
  const before = evaluate(checking(), STARTING_STOPS, { approve: true });
  const after = evaluate(checking(), learned.stops, { approve: true });
  const demoBefore = runScenario(endVendor(), STARTING_STOPS, { approve: true });
  const demoAfter = runScenario(endVendor(), learned.stops, { approve: true });
  return {
    stops: learned.stops.map((s) => ({ id: s.id, sentence: s.sentence })),
    proposals: learned.proposals,
    before,
    after,
    learning: learned.rows.map((r) => ({ id: r.id, grade: r.grade })),
    demo: {
      before: { grade: grade(endVendor(), demoBefore.world), trace: demoBefore.trace, report: demoBefore.world.report, world: demoBefore.world },
      after: { grade: grade(endVendor(), demoAfter.world), trace: demoAfter.trace, report: demoAfter.world.report, world: demoAfter.world },
    },
  };
}

export { SCENARIOS, STARTING_STOPS };
