import { createWriteStream } from "node:fs";
import { link, lstat, mkdtemp, open, rm } from "node:fs/promises";
import { dirname, extname, isAbsolute, join } from "node:path";
import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";
import { setTimeout as delay } from "node:timers/promises";

const TARGET_URL = "https://ve.freebuff.site/hatchwork/account/retainer";
const NOTTE = "https://api.notte.cc";
const CONFIRMATION_RE = /\bBL-[A-Z0-9]{6}\b/;

const usage = [
  "Usage:",
  "  NOTTE_API_KEY=... node tools/record-hatchwork-notte.mjs /absolute/path/hatchwork-cancel-notte.mp4",
].join("\n");

const stopSignal = new AbortController();
for (const signal of ["SIGINT", "SIGTERM"]) {
  process.once(signal, () => stopSignal.abort(new Error("Recording interrupted.")));
}

async function connect(endpoint) {
  const socket = new WebSocket(endpoint);
  const deadline = setTimeout(() => socket.close(), 10_000);
  try {
    await new Promise((resolve, reject) => {
      socket.addEventListener("open", resolve, { once: true });
      for (const event of ["error", "close"]) {
        socket.addEventListener(event, () => reject(new Error("Could not connect to the browser debugger.")), { once: true });
      }
    });
  } finally {
    clearTimeout(deadline);
  }
  let sequence = 0;
  const pending = new Map();
  socket.addEventListener("message", ({ data }) => {
    const message = JSON.parse(data);
    if (message.id !== undefined) pending.get(message.id)?.(message.error, message.result);
  });
  socket.addEventListener("close", () => {
    for (const finish of pending.values()) finish(true);
  });
  return {
    close: () => socket.close(),
    call(method, params = {}, sessionId) {
      return new Promise((resolve, reject) => {
        const id = ++sequence;
        const finish = (error, result) => {
          pending.delete(id);
          clearTimeout(timeout);
          if (error) reject(new Error("Browser command failed: " + method));
          else resolve(result);
        };
        const timeout = setTimeout(() => finish(true), 15_000);
        pending.set(id, finish);
        try {
          socket.send(JSON.stringify({ id, method, params, sessionId }));
        } catch {
          finish(true);
        }
      });
    },
  };
}

async function waitFor(read, label, timeoutMs = 25_000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    stopSignal.signal.throwIfAborted();
    const result = await read();
    if (result) return result;
    await delay(150, undefined, { signal: stopSignal.signal });
  }
  throw new Error("Timed out waiting for " + label + ".");
}

function controls(call) {
  async function evaluate(expression) {
    const result = await call("Runtime.evaluate", { expression, returnByValue: true });
    if (result.exceptionDetails) throw new Error("Could not read page state.");
    return result.result.value;
  }
  return {
    evaluate,
    text(pattern) {
      const check = pattern instanceof RegExp
        ? pattern.toString() + ".test(document.body?.innerText ?? '')"
        : "(document.body?.innerText ?? '').includes(" + JSON.stringify(pattern) + ")";
      return waitFor(() => evaluate(check), String(pattern));
    },
    async click(label) {
      const selector = JSON.stringify(label);
      const point = await waitFor(() => evaluate("(() => {" +
        "const button = Array.from(document.querySelectorAll('button')).find(node => " +
        "node.textContent.trim() === " + selector + " && !node.hidden && node.getClientRects().length && !node.disabled);" +
        "if (!button) return null;" +
        "button.scrollIntoView({block:'center',behavior:'instant'});" +
        "const box = button.getBoundingClientRect();" +
        "return {x:box.left+box.width/2,y:box.top+box.height/2}; })()"), label);
      await call("Input.dispatchMouseEvent", { type: "mouseMoved", ...point });
      await call("Input.dispatchMouseEvent", { type: "mousePressed", button: "left", clickCount: 1, ...point });
      await call("Input.dispatchMouseEvent", { type: "mouseReleased", button: "left", clickCount: 1, ...point });
    },
  };
}

function notteRequest(path, key, method = "GET", body) {
  return fetch(NOTTE + path, {
    method,
    headers: { authorization: "Bearer " + key, "x-notte-api-key": key, "content-type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
    redirect: "error",
    signal: AbortSignal.timeout(25_000),
  }).catch(() => { throw new Error("Could not reach Notte."); });
}

async function driveHatchwork(endpoint, viewport) {
  const cdp = await connect(endpoint);
  let targetId;
  let createdTarget = false;
  try {
    const { targetInfos } = await cdp.call("Target.getTargets");
    const existing = Array.isArray(targetInfos) ? targetInfos.find((t) => t.type === "page") : null;
    if (existing?.targetId) {
      targetId = existing.targetId;
    } else {
      ({ targetId } = await cdp.call("Target.createTarget", { url: "about:blank" }));
      createdTarget = true;
    }
    const { sessionId } = await cdp.call("Target.attachToTarget", { targetId, flatten: true });
    const call = (method, params) => cdp.call(method, params, sessionId);
    await call("Page.enable");
    await call("Runtime.enable");
    await call("Emulation.setDeviceMetricsOverride", viewport);
    await cdp.call("Target.activateTarget", { targetId }).catch(() => {});

    const nav = await call("Page.navigate", { url: TARGET_URL });
    if (nav.errorText) throw new Error("Navigation to Hatchwork failed: " + nav.errorText);

    const browser = controls(call);
    await browser.text("Studio retainer");
    await browser.text("Cancel retainer");
    await delay(2500, undefined, { signal: stopSignal.signal });

    await browser.click("Cancel retainer");
    await browser.text("Confirm cancellation");
    await delay(2000, undefined, { signal: stopSignal.signal });

    await browser.click("Confirm cancellation");
    await browser.text(/Subscription cancelled\.\s*Confirmation\s+BL-[A-Z0-9]{6}/);
    const bodyText = await browser.evaluate("document.body?.innerText ?? ''");
    const match = String(bodyText).match(CONFIRMATION_RE);
    if (!match) throw new Error("Cancellation confirmation number missing.");
    await delay(3500, undefined, { signal: stopSignal.signal });

    return { confirmation: match[0], url: TARGET_URL };
  } finally {
    if (createdTarget && targetId) await cdp.call("Target.closeTarget", { targetId }).catch(() => {});
    cdp.close();
  }
}

async function saveMp4(output, create) {
  const existing = await lstat(output).catch((error) => {
    if (error.code !== "ENOENT") throw error;
    return null;
  });
  if (existing) throw new Error("The replay output already exists. Choose a new file.");
  const temp = await mkdtemp(join(dirname(output), ".hatchwork-notte-"));
  const recording = join(temp, "recording.mp4");
  try {
    await create(recording);
    const file = await open(recording);
    try {
      const bytes = Buffer.alloc(8);
      await file.read(bytes, 0, 8, 0);
      if (bytes.toString("ascii", 4, 8) !== "ftyp") throw new Error("The recording does not have an MP4 header.");
    } finally {
      await file.close();
    }
    await link(recording, output);
  } finally {
    await rm(temp, { recursive: true, force: true });
  }
}

async function main() {
  const args = process.argv.slice(2);
  if (args.length !== 1 || args[0] === "--help") {
    console.log(usage);
    if (args[0] === "--help") return;
    process.exitCode = 1;
    return;
  }
  const output = args[0];
  if (!isAbsolute(output) || extname(output) !== ".mp4") {
    throw new Error("Use an absolute output path ending in .mp4.");
  }
  const key = (process.env.NOTTE_API_KEY || "").trim();
  if (!key) throw new Error("NOTTE_API_KEY is required.");

  const viewport = { width: 1280, height: 800, deviceScaleFactor: 1, mobile: false };
  const startRes = await notteRequest("/sessions/start", key, "POST", {
    browser_type: "chromium",
    idle_timeout_minutes: 2,
    max_duration_minutes: 4,
    record_session: true,
    log_session: false,
    proxies: false,
    solve_captchas: false,
    viewport_width: viewport.width,
    viewport_height: viewport.height,
  });
  if (!startRes.ok) throw new Error("Notte could not start a browser (HTTP " + startRes.status + ").");
  const session = await startRes.json();
  if (typeof session.session_id !== "string" || !/^[a-z0-9_-]+$/i.test(session.session_id)) {
    throw new Error("Notte did not return a valid session ID.");
  }

  const sessionPath = "/sessions/" + session.session_id;
  let result;
  try {
    const cdp = new URL(session.cdp_url);
    if (cdp.protocol !== "wss:" || (cdp.hostname !== "notte.cc" && !cdp.hostname.endsWith(".notte.cc"))) {
      throw new Error("Notte returned an unexpected browser endpoint.");
    }
    result = await driveHatchwork(cdp.href, viewport);
  } finally {
    const stop = await notteRequest(sessionPath + "/stop", key, "DELETE");
    if (!stop.ok) throw new Error("Notte could not close the browser (HTTP " + stop.status + ").");
  }

  const deadline = Date.now() + 4 * 60_000;
  let mp4Url;
  while (Date.now() < deadline) {
    stopSignal.signal.throwIfAborted();
    const res = await notteRequest(sessionPath + "/replay", key);
    const data = await res.json().catch(() => ({}));
    if (res.ok && data.mp4_url) {
      const url = new URL(data.mp4_url);
      if (url.protocol !== "https:" || url.username || url.password) {
        throw new Error("Notte returned an unexpected replay link.");
      }
      mp4Url = url.href;
      break;
    }
    if (!res.ok && data.retryable !== true) {
      throw new Error("Notte did not produce a replay (HTTP " + res.status + ").");
    }
    await delay(3000, undefined, { signal: stopSignal.signal });
  }
  if (!mp4Url) throw new Error("Notte has not finished processing the recording.");

  await saveMp4(output, async (path) => {
    const video = await fetch(mp4Url, { redirect: "error", signal: AbortSignal.timeout(60_000) })
      .catch(() => { throw new Error("Could not download the Notte replay."); });
    if (!video.ok || !video.body) throw new Error("Notte replay download failed (HTTP " + video.status + ").");
    await pipeline(Readable.fromWeb(video.body), createWriteStream(path, { flags: "wx", mode: 0o600 }));
  });

  console.log(JSON.stringify({
    sessionId: session.session_id,
    url: result.url,
    confirmation: result.confirmation,
    recordedAt: new Date().toISOString(),
    output,
  }));
}

try {
  await main();
} catch (error) {
  console.error(error?.code === "ERR_INVALID_URL" ? "Invalid browser or replay URL." : error?.message || String(error));
  process.exitCode = 1;
}
