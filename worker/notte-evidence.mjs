import { NOTTE_BASE, notteHeaders, notteSessionId } from "./stack.mjs";

async function sessionRequest(env, sessionId, endpoint, init, call) {
  if (!env.NOTTE_API_KEY || !notteSessionId(sessionId)) return null;
  try {
    return await call(`${NOTTE_BASE}/sessions/${sessionId}/${endpoint}`, {
      ...init,
      headers: notteHeaders(env),
      redirect: "error",
      signal: AbortSignal.timeout(5000),
    });
  } catch {
    return null;
  }
}

export async function notteFrame(env, origin, sessionId, call = fetch) {
  // Observe is read-only with metadata updates off. Only the screenshot bytes
  // leave the Worker, never the browser's inputs, controls or access URLs.
  const res = await sessionRequest(env, sessionId, "page/observe?update_metadata=false", {
    method: "POST",
    body: JSON.stringify({ max_nb_actions: 1 }),
  }, call);
  if (!res?.ok) return null;

  const body = await res.json().catch(() => null);
  const raw = body?.screenshot?.raw;
  if (typeof raw !== "string" || raw.length > 4_000_000) return null;
  try {
    const page = new URL(body.metadata.url);
    if (page.origin !== origin || !page.pathname.startsWith("/hatchwork/")) return null;
    const bytes = Uint8Array.from(atob(raw), (byte) => byte.charCodeAt(0));
    if (bytes[0] !== 0xff || bytes[1] !== 0xd8 || bytes[2] !== 0xff) return null;
    return bytes;
  } catch {
    return null;
  }
}

export async function notteReplay(env, sessionId, call = fetch) {
  const res = await sessionRequest(env, sessionId, "replay", { method: "GET" }, call);
  if (!res) return { state: "unavailable" };
  const body = await res.json().catch(() => null);
  if (!res.ok) {
    return { state: body?.retryable === true ? "processing" : "unavailable" };
  }
  try {
    const url = new URL(body?.mp4_url);
    if (url.protocol === "https:" && !url.username && !url.password) {
      return { state: "ready", url: url.href };
    }
  } catch {
    // There is no playable MP4 in this response.
  }
  return { state: "unavailable" };
}
