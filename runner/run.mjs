// Run the agent on the sponsor stack when the keys exist.
//   node runner/run.mjs            run the mirror here, no keys needed
//   node runner/run.mjs --stack    run inside Smol Machines and trace to TraceRoot
//
// Without keys this prints exactly which key is missing. It never pretends a
// sponsor run happened.

import { writeFileSync, mkdirSync } from "node:fs";
import { createMachine, exec, destroyMachine, hasSmol } from "./smol.mjs";
import { withTrace, hasTraceRoot } from "./traceroot.mjs";
import { hasNotte } from "./notte.mjs";
import { runDemo } from "../engine/api.js";

const REPO = process.env.REPO_URL || "https://github.com/yfandev/vendor-exit.git";
const stack = process.argv.includes("--stack");

function report(keys) {
  return [
    "Sponsor stack",
    `  OpenAI       ${process.env.OPENAI_API_KEY ? "key present" : "no key"}`,
    `  TraceRoot    ${keys.traceroot ? "key present" : "no key"}`,
    `  Notte        ${keys.notte ? "key present" : "no key"}`,
    `  Smol Machines ${keys.smol ? "token present" : "no token"}`,
  ].join("\n");
}

const keys = { traceroot: hasTraceRoot(), notte: hasNotte(), smol: hasSmol() };
console.log(report(keys));

if (!stack) {
  const out = runDemo();
  console.log(`Mirror run: before ${out.before.score.trusted}/${out.before.score.total}, after ${out.after.score.trusted}/${out.after.score.total}`);
  console.log("This is the local mirror. Add --stack to run on Smol Machines.");
  process.exit(0);
}

if (!keys.smol) {
  console.error("Cannot run the stack: SMOL_CLOUD_TOKEN is missing.");
  process.exit(1);
}

const machine = await createMachine("vendor-exit-run");
console.log(`Smol machine ${machine.id || machine.name} is up.`);

try {
  const clone = await exec(machine.id, [
    "sh",
    "-lc",
    `cd /workspace && git clone --depth 1 ${REPO} repo && cd repo && node --test tests/*.test.mjs && node evals/run.mjs`,
  ]);
  if (clone.exitCode !== 0) {
    console.error(clone.stdout || "", clone.stderr || "");
    process.exit(clone.exitCode || 1);
  }
  const { trace } = await withTrace(
    "vendor-exit-run",
    async () => ({ exitCode: clone.exitCode, machine: machine.id }),
    { machine: machine.id, repo: REPO, notte: keys.notte },
  );
  mkdirSync(new URL("../evals/results/", import.meta.url), { recursive: true });
  writeFileSync(new URL("../evals/results/trace.json", import.meta.url), JSON.stringify(trace, null, 2));
  console.log(`Machine exit code ${clone.exitCode}. Trace recorded: ${keys.traceroot ? "TraceRoot" : "local file"} .`);
  console.log(clone.stdout.slice(-2000));
} finally {
  await destroyMachine(machine.id);
}
