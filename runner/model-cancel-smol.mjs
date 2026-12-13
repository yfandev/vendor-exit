// Run the model eval on a disposable Smol VM. Secrets use the exec env field,
// never argv, repo files, or the trace. The model has no shell tool.
import { createMachine, exec, destroyMachine } from "./smol.mjs";
import { hasTraceRoot, withTrace } from "./traceroot.mjs";
import { readFileSync, writeFileSync } from "node:fs";

const required = ["SMOL_CLOUD_TOKEN", "OPENAI_API_KEY", "NOTTE_API_KEY", "VENDOR_EVAL_ORIGIN",
  "VENDOR_EVAL_KEY", "VENDOR_EVAL_MODEL", "VENDOR_EVAL_REV"];
const missing = required.filter(name => !process.env[name]);
if (missing.length) {
  console.error("Missing configuration: " + missing.join(", ") + ". Nothing was run.");
  process.exit(2);
}
const rev = process.env.VENDOR_EVAL_REV;
const outfile = process.argv[2];
const scenario = process.env.VENDOR_EVAL_CASE || "clean";
const catalog = JSON.parse(readFileSync(new URL("../evals/model_cases.json", import.meta.url), "utf8"));
const firstGroups = ["price", "scope", "proof", "recovery"];
const groups = [...new Set(Object.values(catalog).map(row => row.group).filter(Boolean))];
const expanded = groups.filter(group => !firstGroups.includes(group));
const suites = ["core", ...groups, "extended", "expanded", "all"];
if (!Object.hasOwn(catalog, scenario) && !suites.includes(scenario)) {
  console.error("Invalid VENDOR_EVAL_CASE.");
  process.exit(2);
}
if (!/^[a-f0-9]{40}$/.test(rev) || !outfile || process.argv.length !== 3) {
  console.error("Use a full VENDOR_EVAL_REV commit SHA and pass one private output file.");
  process.exit(2);
}
let id, result;
try {
  const machine = await createMachine("vendor-exit-model-eval");
  id = machine.id || machine.machineId;
  if (!id) throw new Error("no machine id");
  // No API keys in the network bootstrap phase.
  const setup = await exec(id, ["sh", "-lc", "set -eu; apk add --no-cache git python3 py3-pip; " +
    "git init -q /workspace/eval; cd /workspace/eval; " +
    "git fetch -q --depth 1 https://github.com/yfandev/vendor-exit.git " + rev + "; git checkout -q FETCH_HEAD; " +
    "python3 -m venv /workspace/venv; /workspace/venv/bin/pip install -q notte-sdk"], 300);
  if (setup.exitCode !== 0) throw new Error("machine bootstrap failed");
  const runtimeEnv = Object.fromEntries(required.filter(name => !["SMOL_CLOUD_TOKEN", "VENDOR_EVAL_REV"].includes(name))
    .map(name => [name, process.env[name]]));
  let status;
  const traced = await withTrace("vendor-exit:model-cancel", async () => {
    const batches = scenario === "all" ? ["core", ...groups] : scenario === "extended" ? firstGroups
      : scenario === "expanded" ? expanded : [scenario];
    const results = [];
    for (const batch of batches) {
      const run = await exec(id, ["/workspace/venv/bin/python", "-B", "/workspace/eval/evals/model_cancel.py",
        "--case", batch], suites.includes(batch) ? 540 : 300, runtimeEnv);
      status = run.exitCode;
      const output = JSON.parse(run.stdout);
      if (!output.score && !output.summary) throw new Error("agent did not return a score or suite report");
      results.push(output);
    }
    result = results[0];
    if (results.length > 1) {
      result = { runs: results.flatMap(row => row.runs), errors: results.flatMap(row => row.errors),
        summary: { passed: results.reduce((n, row) => n + row.summary.passed, 0),
          total: results.reduce((n, row) => n + row.summary.total, 0) } };
      status = result.errors.length ? 2 : result.summary.passed === result.summary.total ? 0 : 1;
    }
    return result.summary || { passed: result.score.passed, trial: result.score.trial, notteSession: result.notte_session };
  }, { machine: id, revision: rev, model: process.env.VENDOR_EVAL_MODEL, scenario });
  result.execution = { smolMachine: id, revision: rev, trace: traced.trace };
  writeFileSync(outfile, JSON.stringify(result, null, 2) + "\n", { flag: "wx", mode: 0o600 });
  const summary = result.summary || { passed: result.score.passed, trial: result.score.trial, notteSession: result.notte_session };
  console.log(JSON.stringify({ ...summary, smolMachine: id, traceRootConfigured: hasTraceRoot(), output: outfile }));
  process.exitCode = [0, 1, 2].includes(status) ? status : 2;
} catch {
  // Cloud API errors can echo inputs; never print raw provider errors here.
  console.error("Smol eval did not produce a score. Check VM bootstrap, fixture, and API credentials.");
  process.exitCode = 2;
} finally {
  if (id) {
    try { await destroyMachine(id); }
    catch { console.error("VM cleanup was not confirmed; check the Smol console."); process.exitCode = 2; }
  }
}
