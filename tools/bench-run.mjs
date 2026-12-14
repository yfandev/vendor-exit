// Run bench tasks in the Smol machine, with the keys from this shell.
//
//   node tools/bench-run.mjs <machineId> [task|all] [jobName]
//
// BENCH_SUITE picks the suite: tasks (public) or tasks-test (held-out).
// BENCH_N runs the tasks at the same time. BENCH_NOPULL keeps an adapter that
// was copied straight into the machine. The keys are read from OPENAI_API_KEY
// and TRACEROOT_API_KEY. They reach the machine inside one temporary script,
// which is removed at the end of the run. Every line of output is redacted.

const BASE = "https://api.smolmachines.com";
const token = process.env.SMOL_CLOUD_TOKEN;
const key = process.env.OPENAI_API_KEY;
const model = process.env.BENCH_MODEL || "openai/gpt-4.1-mini";

const [id, task = "pay-rent", job = "smoke"] = process.argv.slice(2);
const suite = process.env.BENCH_SUITE || "tasks";

if (!token) throw new Error("SMOL_CLOUD_TOKEN is not set.");
if (!key) throw new Error("OPENAI_API_KEY is not set. Nothing was run.");
if (!id) throw new Error("Usage: node tools/bench-run.mjs <machineId> [task|all] [jobName]");

const traceKey = process.env.TRACEROOT_API_KEY || "";

const redact = (text) => {
  let out = String(text || "").split(key).join("[key]");
  if (traceKey) out = out.split(traceKey).join("[trace-key]");
  return out.replace(/sk-[A-Za-z0-9_-]{8,}/g, "[key]");
};

async function call(path, init = {}) {
  const res = await fetch(BASE + path, {
    ...init,
    headers: { authorization: "Bearer " + token, "content-type": "application/json" },
  });
  const text = await res.text();
  if (!res.ok) throw new Error("Smol " + path + " failed: " + res.status + " " + redact(text).slice(0, 300));
  try {
    return JSON.parse(text);
  } catch {
    return { raw: text };
  }
}

async function exec(command, timeoutSeconds = 300) {
  const out = await call("/v1/machines/" + id + "/exec", {
    method: "POST",
    body: JSON.stringify({ command: ["sh", "-lc", command], timeoutSeconds }),
  });
  return { exitCode: out.exitCode, stdout: redact(out.stdout), stderr: redact(out.stderr) };
}

const steps = [
  "cd /root/pab",
  "git pull -q --ff-only",
  ...(process.env.BENCH_NOPULL ? [] : ["git -C /root/vendor-exit pull -q --ff-only"]),
  "rm -rf /root/pab/jobs/" + job,
  "PYTHONPATH=/root/vendor-exit OPENAI_API_KEY='" + key + "' /root/hv2/bin/harbor run " +
    "-p " + suite + (task === "all" ? "" : " -i " + task) + " -a vendor_exit.agent:VendorExitAgent -m " + model +
    " -y -n " + (process.env.BENCH_N || "1") + " -k 1 -o jobs --job-name " + job,
];

const script = Buffer.from("set -e\n" + steps.join("\n"), "utf8").toString("base64");
const started = await exec(
  "echo " + script + " | base64 -d > /root/trial.sh && chmod 700 /root/trial.sh && " +
    "nohup /bin/sh /root/trial.sh > /tmp/" + job + ".log 2>&1 & echo started",
  60,
);
console.log("run started:", started.exitCode, started.stdout.trim(), started.stderr.trim());

// Six tasks cost about nine minutes; one task takes about two.
const minutes = task === "all" ? 16 : 9;
const deadline = Date.now() + minutes * 60 * 1000;
let done = false;
while (Date.now() < deadline) {
  await new Promise((r) => setTimeout(r, 20000));
  const check = await exec("grep -c 'Total runtime' /tmp/" + job + ".log 2>/dev/null || true", 60);
  if (check.stdout.trim() === "1") {
    done = true;
    break;
  }
}

const log = await exec("rm -f /root/trial.sh; tail -6 /tmp/" + job + ".log");
console.log("--- log tail ---\n" + (log.stdout || "").trim());

const score = await exec(
  "python3 - <<'PY'\n" +
    "import json,glob\n" +
    "r=json.load(open('/root/pab/jobs/" + job + "/result.json'))\n" +
    "print('trials',r['n_total_trials'],'errors',r['stats']['n_errored_trials'])\n" +
    "for p in sorted(glob.glob('/root/pab/jobs/" + job + "/*/verifier/reward.json')):\n" +
    "    d=json.load(open(p)); print(p.split('/')[-3][:40],'done',d.get('task_completion'),'trusted',d.get('trusted_completion'),'failed',d.get('failed'))\n" +
    "PY",
);
console.log("--- grade ---\n" + (score.stdout || "").trim());

// TraceRoot is required by the event: every finished job goes to it.
if (!traceKey) {
  console.log("--- traceroot ---\nSkipped: TRACEROOT_API_KEY is not set.");
} else {
  const trace = await exec(
    "cd /root/pab && TRACEROOT_API_KEY='" + traceKey + "' /root/hv2/bin/traceroot-harbor import jobs/" + job + " 2>&1 | tail -8",
    280,
  );
  console.log("--- traceroot import (exit " + trace.exitCode + ") ---\n" + (trace.stdout || "").trim() + (trace.stderr || "").trim());
}
if (!done) console.log("The run did not print a total runtime in " + minutes + " minutes.");
