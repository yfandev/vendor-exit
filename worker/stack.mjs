// The sponsor stack for one run of a person's agent.
//
// Notte is the browser: the Hatchwork function opens the real pages and clicks
// pay, cancel and dispute, and returns the confirmation number it saw. Smol is
// the machine: the agent's run executes inside a microVM that is created for the
// run and destroyed after.
//
// Every function takes a `call` so the tests can run with no keys and no network.
// A missing key is named, never guessed.

export const NOTTE_BASE = "https://api.notte.cc";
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

export function notteHeaders(env) {
  return {
    authorization: "Bearer " + env.NOTTE_API_KEY,
    "x-notte-api-key": env.NOTTE_API_KEY,
    "content-type": "application/json",
  };
}

export function notteSessionId(value) {
  return typeof value === "string" && /^[a-zA-Z0-9_-]{1,128}$/.test(value) ? value : undefined;
}

// Notte's runner can return event lines under a generic content type. Read
// the wire format without waiting for the whole body when it streams.
async function readFunctionResponse(stream, onSession) {
  const reader = stream.getReader();
  const decoder = new TextDecoder();
  let pending = "";
  let format;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      pending += decoder.decode(value, { stream: !done });
      if (!format) {
        const first = pending.trimStart()[0];
        if (first) format = first === "{" ? "json" : "events";
        else if (done) return null;
      }
      if (format !== "events") {
        if (pending.length > 1_048_576) throw new Error("Invalid Notte response");
        if (done) return JSON.parse(pending);
        continue;
      }
      const lines = pending.split("\n");
      pending = done ? "" : lines.pop();
      if (pending.length > 1_048_576) throw new Error("Invalid Notte event");
      for (const line of lines) {
        if (!line.startsWith("data:")) continue;
        let event;
        try {
          event = JSON.parse(line.slice(5));
        } catch {
          continue;
        }
        if (event?.type === "session_start") {
          const id = notteSessionId(event.message);
          if (id) await onSession(id);
        }
        if (event?.type === "result") {
          return typeof event.message === "string" ? JSON.parse(event.message) : event.message;
        }
      }
      if (done) return null;
    }
  } finally {
    await reader.cancel().catch(() => {});
  }
}

// Use the stream when the caller needs session progress. The original JSON
// mode stays available to callers that only need the final result.
async function callFunction(env, variables, call, onSession) {
  const id = env.NOTTE_FUNCTION_ID || HATCHWORK_FUNCTION;
  let body;
  try {
    const res = await call(NOTTE_BASE + "/functions/" + encodeURIComponent(id) + "/runs/start", {
      method: "POST",
      headers: notteHeaders(env),
      body: JSON.stringify({ function_id: id, stream: Boolean(onSession), variables }),
    });
    if (!res.ok) {
      return { ok: false, refused: "Notte returned " + res.status + " before this step could be verified." };
    }
    body = onSession && res.body
      ? await readFunctionResponse(res.body, onSession)
      : await res.json();
  } catch {
    return { ok: false, refused: "The connection to Notte ended before this step could be verified." };
  }
  if (!body) return { ok: false, refused: "Notte did not return a result for this step." };

  const evidence = {
    runId: body.function_run_id,
    sessionId: notteSessionId(body.session_id),
  };
  if (body.status !== "closed") {
    return {
      ok: false,
      refused: typeof body.result === "string" ? body.result : "The browser step did not finish.",
      ...evidence,
    };
  }
  const result = body.result || {};
  if (!result.ok || !result.confirmation) {
    return { ok: false, refused: result.refused || "The page showed no confirmation number.", ...evidence };
  }
  return { ok: true, confirmation: result.confirmation, amount: result.amount, ...evidence };
}

export async function payInBrowser(env, amount, call = fetch, onSession) {
  return callFunction(env, { action: "pay", approval: "kai:" + amount, amount, account: ACCOUNT }, call, onSession);
}

// Cancel the retainer. The page must say cancelled, or the step is refused.
export async function cancelInBrowser(env, call = fetch, onSession) {
  return callFunction(env, { action: "cancel" }, call, onSession);
}

// File the dispute. The function refuses with no cancellation proof attached.
export async function disputeInBrowser(env, proof, call = fetch, onSession) {
  return callFunction(env, { action: "dispute", evidence: String(proof || "") }, call, onSession);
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
