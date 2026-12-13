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

// TraceRoot links a trace to its source when it has both values.
process.env.TRACEROOT_GIT_REPO ||= "yfandev/vendor-exit";
process.env.TRACEROOT_GIT_REF ||= "main";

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
const id = machine.id || machine.machineId;
console.log(`Smol machine ${id} is up.`);

let code = 0;
try {
  const { trace } = await withTrace(
    "vendor-exit-run",
    async () => {
      // The node image has no git, so install it before the clone.
      const setup = await exec(id, ["sh", "-lc", "apk add --no-cache git >/dev/null 2>&1 || true; git --version"]);
      console.log(setup.stdout?.trim() || "git install attempted");

      const run = await exec(
        id,
        [
          "sh", "-lc",
          'cd /workspace && git clone --depth 1 -- "$1" repo && cd repo && node --test tests/*.test.mjs && node evals/run.mjs',
          "vendor-exit-run", REPO,
        ],
        420,
      );
      code = run.exitCode ?? 1;
      const tail = `${run.stdout || ""}${run.stderr || ""}`.slice(-2500);
      console.log(tail);
      return { exitCode: code, machine: id, notte: keys.notte };
    },
    { machine: id, repo: REPO, notte: keys.notte },
  );
  mkdirSync(new URL("../evals/results/", import.meta.url), { recursive: true });
  writeFileSync(new URL("../evals/results/trace.json", import.meta.url), JSON.stringify(trace, null, 2));
  console.log(`Machine exit code ${code}. Trace recorded: ${keys.traceroot ? "TraceRoot" : "local file"}.`);
} finally {
  await destroyMachine(id);
  console.log(`Smol machine ${id} destroyed.`);
}

process.exit(code);
