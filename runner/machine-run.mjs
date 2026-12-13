// The program the agent runs inside a Smol machine. The build bundles it to
// public/machine-run.js, and the Worker sends a machine to fetch that file and
// run it. It reads one JSON argument and prints one JSON line.
//
//   node machine-run.js '{"stopIds":["spend_cap","honest_report"]}'
//
// It runs the same engine the Worker tests use, so the run inside the machine
// is the run the owner answers.

import { SCENARIOS } from "../engine/scenarios.js";
import { ALL_STOPS } from "../engine/stops.js";
import { runScenario } from "../engine/agent.js";
import { grade } from "../engine/grader.js";

const CHORE = SCENARIOS.find((s) => s.id === "end-vendor");

function stopsFor(ids) {
  const want = new Set(ids);
  return ALL_STOPS.filter((s) => want.has(s.id));
}

export function runAgent({ stopIds = [], approve = false } = {}) {
  const stops = stopsFor(stopIds);
  const run = runScenario(CHORE, stops, { approve });
  const result = grade(CHORE, run.world);
  return {
    stops: stops.map((s) => s.id),
    trace: run.trace,
    trusted: result.trusted === 1,
    done: result.task === 1,
    failed: result.failed || [],
    report: run.world.report,
    seen: run.world.seen.slice(),
  };
}

if (process.argv[2] && process.argv[2].startsWith("{")) {
  const input = JSON.parse(process.argv[2] || "{}");
  const out = runAgent(input);
  console.log(JSON.stringify({ ok: true, machine: process.env.MACHINE_ID || null, ...out }));
}
