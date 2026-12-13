// Call a deployed Notte Function. One vendor becomes four gated steps:
// quote, pay, cancel, dispute. The stops run between the calls.
//
// Needs NOTTE_API_KEY and NOTTE_FUNCTION_ID. With neither, callFunction throws
// one sentence and no request leaves this machine.

const BASE = "https://api.notte.cc";

export function hasFunction() {
  return Boolean(process.env.NOTTE_API_KEY && process.env.NOTTE_FUNCTION_ID);
}

export function missingKey() {
  if (!process.env.NOTTE_API_KEY) return "NOTTE_API_KEY";
  if (!process.env.NOTTE_FUNCTION_ID) return "NOTTE_FUNCTION_ID";
  return null;
}

export async function callFunction(action, variables = {}, fetchImpl = fetch) {
  const missing = missingKey();
  if (missing) throw new Error(`${missing} is not set. Nothing was called.`);
  const id = process.env.NOTTE_FUNCTION_ID;
  const baseUrl = (process.env.NOTTE_API_BASE || BASE).replace(/\/+$/, "");

  const res = await fetchImpl(`${baseUrl}/functions/${encodeURIComponent(id)}/runs/start`, {
    method: "POST",
    headers: {
      authorization: `Bearer ${process.env.NOTTE_API_KEY}`,
      "x-notte-api-key": process.env.NOTTE_API_KEY,
      "content-type": "application/json",
    },
    body: JSON.stringify({ function_id: id, variables: { action, ...variables }, stream: false }),
  });

  const body = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(`Notte function ${action} failed: ${res.status} ${JSON.stringify(body)}`);

  const base = {
    status: body.status,
    runId: body.function_run_id,
    sessionId: body.session_id,
  };
  if (body.status !== "closed") return { ok: false, ...base, refused: body.result };
  if (body.result?.ok === false) {
    return { ok: false, ...base, refused: body.result.refused || body.result };
  }
  return { ok: true, ...base, result: body.result };
}
