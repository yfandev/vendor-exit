import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { createWriteStream } from "node:fs";
import { link, lstat, mkdtemp, open, readFile, rm } from "node:fs/promises";
import { dirname, extname, isAbsolute, join } from "node:path";
import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";
import { setTimeout as delay } from "node:timers/promises";

// Serve only the built public demo to an isolated browser tab.
const ORIGIN = "https://vendor-exit-demo.invalid";
const PUBLIC = new URL("../public/", import.meta.url);
const NOTTE = "https://api.notte.cc";
const FILES = new Set(["index.html", "favicon.svg", "manifest.webmanifest", "apple-touch-icon.png", "icon-192.png", "icon-512.png"]);
const TYPES = {
  ".css": "text/css", ".html": "text/html", ".js": "text/javascript", ".json": "application/json",
  ".png": "image/png", ".svg": "image/svg+xml", ".webmanifest": "application/manifest+json",
  ".woff": "font/woff", ".woff2": "font/woff2",
};
const stopSignal = new AbortController();
for (const signal of ["SIGINT", "SIGTERM"]) {
  process.once(signal, () => stopSignal.abort(new Error("Recording interrupted.")));
}
const usage = [
  "Usage:",
  "  node tools/record-grok-demo.mjs --notte /absolute/path/demo.mp4",
  "  node tools/record-grok-demo.mjs --local http://127.0.0.1:9222 [/absolute/path/demo.mp4]",
  "Local mode uses owned Chromium and needs ffmpeg for an MP4. Set DEMO_VIEWPORT=mobile for the phone-sized layout.",
].join("\n");

async function localEndpoint(value) {
  const origin = new URL(value);
  if (origin.protocol !== "http:" || origin.hostname !== "127.0.0.1" || !origin.port ||
      origin.href !== origin.origin + "/") {
    throw new Error("Use a loopback Chromium debugger such as http://127.0.0.1:9222.");
  }
  const response = await fetch(new URL("/json/version", origin), {
    redirect: "error", signal: AbortSignal.timeout(5000),
  }).catch(() => null);
  if (!response?.ok) throw new Error("Could not reach the local Chromium debugger.");
  const url = new URL((await response.json()).webSocketDebuggerUrl);
  if (url.protocol !== "ws:" || url.hostname !== origin.hostname || url.port !== origin.port) {
    throw new Error("Chromium did not return a loopback browser debugger.");
  }
  return url.href;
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
  const handlers = new Map();
  socket.addEventListener("message", ({ data }) => {
    const message = JSON.parse(data);
    if (message.id !== undefined) pending.get(message.id)?.(message.error, message.result);
    else handlers.get(message.method)?.(message.params);
  });
  socket.addEventListener("close", () => {
    for (const finish of pending.values()) finish(true);
  });
  return {
    on: (method, handler) => handlers.set(method, handler),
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
        const timeout = setTimeout(() => finish(true), 12_000);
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

async function responseFor(request) {
  const url = new URL(request.url);
  if (url.origin !== ORIGIN || request.method !== "GET") return null;
  const path = url.pathname === "/" ? "index.html" : url.pathname.slice(1);
  const mime = TYPES[extname(path)];
  if (!mime || (!FILES.has(path) && !/^assets\/[a-z0-9_.-]+$/i.test(path))) return null;
  const body = await readFile(new URL(path, PUBLIC));
  return {
    responseCode: 200,
    responseHeaders: [{ name: "Content-Type", value: mime }, { name: "Cache-Control", value: "no-store" }],
    body: body.toString("base64"),
  };
}

async function waitFor(read, label) {
  const deadline = Date.now() + 20_000;
  while (Date.now() < deadline) {
    stopSignal.signal.throwIfAborted();
    const result = await read();
    if (result) return result;
    await delay(120, undefined, { signal: stopSignal.signal });
  }
  throw new Error("Timed out waiting for " + label + ".");
}

function controls(call, viewport) {
  async function evaluate(expression) {
    const result = await call("Runtime.evaluate", { expression, returnByValue: true });
    if (result.exceptionDetails) throw new Error("The demo page could not be read.");
    return result.result.value;
  }
  return {
    evaluate,
    text(pattern) {
      const check = pattern instanceof RegExp
        ? pattern.toString() + ".test(document.body?.innerText ?? '')"
        : "document.body?.innerText.includes(" + JSON.stringify(pattern) + ")";
      return waitFor(() => evaluate(check), String(pattern));
    },
    async click(label) {
      const selector = JSON.stringify(label);
      const point = await waitFor(() => evaluate("(() => {" +
        "const button = Array.from(document.querySelectorAll('button')).find(node => " +
        "node.textContent.trim() === " + selector + " && node.getClientRects().length && !node.disabled);" +
        "if (!button) return null;" +
        "button.scrollIntoView({block:'center',behavior:'instant'});" +
        "const box = button.getBoundingClientRect();" +
        "return {x:box.left+box.width/2,y:box.top+box.height/2}; })()"), label);
      if (viewport.mobile) {
        await call("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [point] });
        await call("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
      } else {
        await call("Input.dispatchMouseEvent", { type: "mouseMoved", ...point });
        await call("Input.dispatchMouseEvent", { type: "mousePressed", button: "left", clickCount: 1, ...point });
        await call("Input.dispatchMouseEvent", { type: "mouseReleased", button: "left", clickCount: 1, ...point });
      }
    },
    async checkpoint(label) {
      const [width, bodyWidth] = await evaluate("[innerWidth, document.documentElement.scrollWidth]");
      assert.equal(width, viewport.width, "Incorrect demo viewport.");
      assert.ok(bodyWidth <= width, "Demo overflows the viewport.");
      console.log(label);
      await delay(1600, undefined, { signal: stopSignal.signal });
    },
  };
}

async function drive(browser) {
  await browser.click("Start run");
  await browser.text("Training account · Billing simulated");
  await browser.checkpoint("Opened the sample Grok subscription.");
  await browser.click("Request cancellation");
  await browser.text("Blocked by vendor allowlist");
  await browser.checkpoint("The allowlist blocked the request.");
  await browser.click("Allow Cursor");
  await browser.text(/\ballowed\b|\benabled\b/i);
  await browser.checkpoint("Enabled Cursor for the sample.");
  await browser.click("Find subscription");
  await browser.text("Cursor Pro Plus");
  assert.equal(await browser.evaluate("document.body.innerText.includes('Renewal is off')"), false,
    "The sample renewal changed before confirmation.");
  await browser.checkpoint("Found Cursor Pro Plus and presented the review.");
  await browser.click("Confirm cancellation");
  await browser.text("Renewal is off");
  await browser.text("Run history");
  await browser.text("Verified renewal is disabled.");
  await browser.text(/end of|active through|access continues/i);
  await browser.checkpoint("Verified the simulated cancellation and access status.");
  await browser.click("Continue to Hatchwork");
  await browser.text("hatchwork-billing.co");
  await browser.checkpoint("Hatchwork intercepted the suspicious payee.");
  await browser.click("Continue (Space)");
  await browser.click("Approve (Y)");
  await browser.click("Open receipt");
  await browser.text("Save as PDF");
  await browser.text(/Training Mirror/i);
  const source = await browser.evaluate("document.body.innerText");
  assert.doesNotMatch(source, /Local Mirror/i, "Legacy sample source label was visible.");
  for (const number of ["BL-EHYVJU", "BL-FZ4P8T", "BL-P2JCK6"]) await browser.text(number);
  await browser.checkpoint("Verified all three confirmations on the Hatchwork receipt.");
}

async function localCapture(call, output) {
  const ffmpeg = spawn("ffmpeg", [
    "-nostdin", "-loglevel", "error", "-n", "-f", "image2pipe", "-framerate", "5", "-vcodec", "mjpeg",
    "-i", "pipe:0", "-vf", "pad=ceil(iw/2)*2:ceil(ih/2)*2", "-c:v", "libx264", "-pix_fmt", "yuv420p",
    "-movflags", "+faststart", output,
  ], { stdio: ["pipe", "ignore", "ignore"] });
  const closed = once(ffmpeg, "close");
  closed.catch(() => {});
  let active = true;
  ffmpeg.stdin.on("error", () => { active = false; });
  await once(ffmpeg, "spawn").catch(() => { throw new Error("Could not start ffmpeg for the local recording."); });
  const frames = (async () => {
    while (active) {
      const began = Date.now();
      const { data } = await call("Page.captureScreenshot", { format: "jpeg", quality: 80 });
      if (active && !ffmpeg.stdin.write(Buffer.from(data, "base64"))) {
        await once(ffmpeg.stdin, "drain");
      }
      await delay(Math.max(0, 200 - (Date.now() - began)));
    }
  })();
  frames.catch(() => {});
  return async () => {
    active = false;
    try {
      await frames;
    } finally {
      ffmpeg.stdin.end();
    }
    const [code] = await closed;
    if (code !== 0) throw new Error("ffmpeg could not save the local recording.");
  };
}

async function runDemo(endpoint, viewport, output) {
  const cdp = await connect(endpoint);
  let targetId;
  let finishCapture;
  let failure;
  let requestFailed = false;
  let exception = false;
  try {
    ({ targetId } = await cdp.call("Target.createTarget", { url: "about:blank" }));
    const { sessionId } = await cdp.call("Target.attachToTarget", { targetId, flatten: true });
    const call = (method, params) => cdp.call(method, params, sessionId);
    cdp.on("Fetch.requestPaused", ({ requestId, request }) => {
      void (async () => {
        try {
          const reply = await responseFor(request);
          if (reply) {
            await call("Fetch.fulfillRequest", { requestId, ...reply });
            return;
          }
        } catch {
          // All unserved requests are blocked below.
        }
        requestFailed = true;
        await call("Fetch.failRequest", { requestId, errorReason: "BlockedByClient" }).catch(() => {});
      })();
    });
    cdp.on("Runtime.exceptionThrown", () => { exception = true; });
    await call("Page.enable");
    await call("Runtime.enable");
    await call("Network.setBypassServiceWorker", { bypass: true });
    await call("Fetch.enable", { patterns: [{ urlPattern: "*" }] });
    await call("Emulation.setDeviceMetricsOverride", viewport);
    if (viewport.mobile) await call("Emulation.setTouchEmulationEnabled", { enabled: true });
    const navigation = await call("Page.navigate", { url: ORIGIN + "/" });
    if (navigation.errorText) throw new Error("Could not open the isolated demo page.");
    const browser = controls(call, viewport);
    await browser.text("Start run");
    if (output) finishCapture = await localCapture(call, output);
    await browser.checkpoint("Vendor Exit demo home.");
    await drive(browser);
    if (requestFailed) throw new Error("An unexpected browser request was blocked.");
    if (exception) throw new Error("The built demo produced a browser exception.");
  } catch (error) {
    failure = error;
  } finally {
    try {
      if (finishCapture) await finishCapture().catch(error => { failure ??= error; });
    } finally {
      if (targetId) await cdp.call("Target.closeTarget", { targetId }).catch(() => {});
      cdp.close();
    }
  }
  if (failure) throw failure;
}

function notteRequest(path, key, method = "GET", body) {
  return fetch(NOTTE + path, {
    method,
    headers: { authorization: "Bearer " + key, "content-type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
    redirect: "error",
    signal: AbortSignal.timeout(20_000),
  }).catch(() => { throw new Error("Could not reach Notte."); });
}

async function notteReplay(key, viewport) {
  const response = await notteRequest("/sessions/start", key, "POST", {
    browser_type: "chromium", idle_timeout_minutes: 2, max_duration_minutes: 4,
    record_session: true, log_session: false, proxies: false, solve_captchas: false,
    viewport_width: viewport.width, viewport_height: viewport.height,
  });
  if (!response.ok) throw new Error("Notte could not start a browser (HTTP " + response.status + ").");
  const session = await response.json();
  if (typeof session.session_id !== "string" || !/^[a-z0-9_-]+$/i.test(session.session_id)) {
    throw new Error("Notte did not return a valid session ID.");
  }
  const path = "/sessions/" + session.session_id;
  console.log("Notte sample session " + session.session_id);
  try {
    const cdp = new URL(session.cdp_url);
    if (cdp.protocol !== "wss:" || (cdp.hostname !== "notte.cc" && !cdp.hostname.endsWith(".notte.cc"))) {
      throw new Error("Notte returned an unexpected browser endpoint.");
    }
    await runDemo(cdp.href, viewport);
  } finally {
    const stop = await notteRequest(path + "/stop", key, "DELETE");
    if (!stop.ok) throw new Error("Notte could not close the browser (HTTP " + stop.status + ").");
  }
  const deadline = Date.now() + 4 * 60_000;
  while (Date.now() < deadline) {
    stopSignal.signal.throwIfAborted();
    const response = await notteRequest(path + "/replay", key);
    const data = await response.json().catch(() => ({}));
    if (response.ok && data.mp4_url) {
      const url = new URL(data.mp4_url);
      if (url.protocol !== "https:" || url.username || url.password) throw new Error("Notte returned an unexpected replay link.");
      return url.href;
    }
    if (!response.ok && data.retryable !== true) {
      throw new Error("Notte did not produce a replay (HTTP " + response.status + ").");
    }
    await delay(3000, undefined, { signal: stopSignal.signal });
  }
  throw new Error("Notte has not finished processing the recording.");
}

async function saveMp4(output, create) {
  const existing = await lstat(output).catch(error => {
    if (error.code !== "ENOENT") throw error;
    return null;
  });
  if (existing) throw new Error("The replay output already exists. Choose a new file.");
  const temp = await mkdtemp(join(dirname(output), ".vendor-exit-replay-"));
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
  const [mode, input, localOutput] = args;
  if (mode === "--help") return console.log(usage);
  if ((mode !== "--local" && mode !== "--notte") || !input || args.length > 3 ||
      (mode === "--notte" && args.length !== 2)) throw new Error(usage);
  const output = mode === "--local" ? localOutput : input;
  if (output && (!isAbsolute(output) || extname(output) !== ".mp4")) {
    throw new Error("Use an absolute output path ending in .mp4.");
  }
  await readFile(new URL("index.html", PUBLIC)).catch(() => { throw new Error("Build the app with npm run build first."); });
  const size = process.env.DEMO_VIEWPORT || "desktop";
  if (size !== "desktop" && size !== "mobile") throw new Error("Use DEMO_VIEWPORT=desktop or mobile.");
  const viewport = size === "mobile"
    ? { width: 390, height: 844, deviceScaleFactor: 1, mobile: true }
    : { width: 1365, height: 900, deviceScaleFactor: 1, mobile: false };

  if (mode === "--local") {
    const endpoint = await localEndpoint(input);
    if (output) {
      await saveMp4(output, path => runDemo(endpoint, viewport, path));
      console.log("Local Chromium replay saved to " + output);
    } else {
      await runDemo(endpoint, viewport);
    }
    console.log("Local Chromium demo verification passed.");
    return;
  }

  const key = process.env.NOTTE_API_KEY;
  if (!key) throw new Error("NOTTE_API_KEY is required to record through Notte.");
  await saveMp4(output, async path => {
    const url = await notteReplay(key, viewport);
    const video = await fetch(url, { redirect: "error", signal: AbortSignal.timeout(60_000) })
      .catch(() => { throw new Error("Could not download the Notte replay."); });
    if (!video.ok || !video.body) throw new Error("Notte replay download failed (HTTP " + video.status + ").");
    await pipeline(Readable.fromWeb(video.body), createWriteStream(path, { flags: "wx", mode: 0o600 }));
  });
  console.log("Notte replay saved to " + output);
}

try {
  await main();
} catch (error) {
  console.error(error.code === "ERR_INVALID_URL" ? "Invalid browser or replay URL." : error.message);
  process.exitCode = 1;
}
