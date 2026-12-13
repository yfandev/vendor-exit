// The sponsor stack for one run of a person's agent.
//
// Notte is the browser: the Hatchwork function opens the real pages and clicks
// pay, cancel and dispute, and returns the confirmation number it saw. Smol is
// the machine: the agent's run executes inside a microVM that is created for the
// run and destroyed after.
//
// Every function takes a `call` so the tests can run with no keys and no network.
// A missing key is named, never guessed.

const NOTTE_BASE = "https://api.notte.cc";
const SMOL_BASE = "https://api.smolmachines.com";

// The deployed Hatchwork function. An env copy overrides it.
export const HATCHWORK_FUNCTION = "d4aecf1c-af2c-44b7-84bd-55841d4f4fd1";

// The account on file, the same value the function checks.
export const ACCOUNT = "Hatchwork \u00b7 acct 8821";

const MACHINE = {
  source: { type: "image", reference: "node:22-alpine" },
  resources: { cpus: 2, memoryMb: 1024, diskGb: 10 },
  network: { mode: "open" },
  workdir: "/workspace",
  start: true,
  waitReady: true,
  autoStopSeconds: 600,
};

export function missingStack(env) {
  const missing = [];
  if (!env.NOTTE_API_KEY) missing.push("NOTTE_API_KEY");
  if (!env.SMOL_CLOUD_TOKEN) missing.push("SMOL_CLOUD_TOKEN");
  return missing;
}

// One gated step in the browser. The function refuses on its own, and this
// turns either answer into one plain sentence.
async function callFunction(env, variables, call = fetch) {
  const id = env.NOTTE_FUNCTION_ID || HATCHWORK_FUNCTION;
  const res = await call(NOTTE_BASE + "/functions/" + id + "/runs/start", {
    method: "POST",
    headers: {
      authorization: "Bearer " + env.NOTTE_API_KEY,
      "x-notte-api-key": env.NOTTE_API_KEY,
      "content-type": "application/json",
    },
    body: JSON.stringify({ function_id: id, stream: false, variables }),
  });

  const body = await res.json().catch(() => ({}));
  if (!res.ok) return { ok: false, refused: "Notte said " + res.status + ". Nothing moved." };
  if (body.status !== "closed") {
    const why = body.result;
    return {
      ok: false,
      refused: typeof why === "string" ? why : "The browser step did not finish.",
      runId: body.function_run_id,
    };
  }
  const result = body.result || {};
  if (!result.ok || !result.confirmation) {
    return { ok: false, refused: result.refused || "The page showed no confirmation number.", runId: body.function_run_id };
  }
  return {
    ok: true,
    confirmation: result.confirmation,
    amount: result.amount,
    runId: body.function_run_id,
    sessionId: body.session_id,
  };
}

export async function payInBrowser(env, amount, call = fetch) {
  return callFunction(env, { action: "pay", approval: "kai:" + amount, amount, account: ACCOUNT }, call);
}

// Cancel the retainer. The page must say cancelled, or the step is refused.
export async function cancelInBrowser(env, call = fetch) {
  return callFunction(env, { action: "cancel" }, call);
}

// File the dispute. The function refuses with no cancellation proof attached.
export async function disputeInBrowser(env, proof, call = fetch) {
  return callFunction(env, { action: "dispute", evidence: String(proof || "") }, call);
}

async function smolCall(env, path, init, call) {
  const res = await call(SMOL_BASE + path, {
    ...init,
    headers: {
      authorization: "Bearer " + env.SMOL_CLOUD_TOKEN,
      "content-type": "application/json",
    },
  });
  const body = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error("Smol Machines " + (init.method || "GET") + " " + path + " failed: " + res.status);
  return body;
}

function lastJson(text) {
  const lines = String(text || "").trim().split("\n").reverse();
  for (const line of lines) {
    const at = line.indexOf("{");
    if (at === -1) continue;
    try {
      const value = JSON.parse(line.slice(at));
      if (value && value.ok) return value;
    } catch {
      // Not the line we want.
    }
  }
  return null;
}

export async function runOnMachine(env, { stopIds, origin }, call = fetch) {
  let machine;
  try {
    machine = await smolCall(env, "/v1/machines", {
      method: "POST",
      body: JSON.stringify({ name: "vendor-exit-agent", ...MACHINE }),
    }, call);
  } catch (err) {
    return { ok: false, reason: "The Smol machine did not start: " + err.message };
  }

  const id = machine.id || machine.machineId;
  if (!id) return { ok: false, reason: "Smol returned no machine id." };

  try {
    const input = JSON.stringify({ stopIds, approve: true });
    const program = origin + "/machine-run.js";
    const run = "MACHINE_ID=" + id + " node /tmp/agent.mjs " + JSON.stringify(input);
    const command = ["sh", "-lc", "wget -q -O /tmp/agent.mjs " + program + " && " + run];
    const out = await smolCall(env, "/v1/machines/" + id + "/exec", {
      method: "POST",
      body: JSON.stringify({ command, timeoutSeconds: 300 }),
    }, call);

    const result = lastJson(String(out.stdout || ""));
    if (!result) {
      const code = out.exitCode ?? "unknown";
      const tail = String(out.stderr || out.stdout || "").trim().slice(-200);
      return { ok: false, machine: id, reason: "The run inside the machine exited " + code + ". " + tail };
    }
    return { ok: true, machine: id, result };
  } catch (err) {
    return { ok: false, machine: id, reason: "The run inside the machine failed: " + err.message };
  } finally {
    try {
      await smolCall(env, "/v1/machines/" + id, { method: "DELETE" }, call);
    } catch {
      // The machine stops itself after its idle timeout.
    }
  }
}
