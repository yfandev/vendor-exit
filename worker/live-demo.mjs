// The live demo: one button, one fresh run, no sign-in.
//
// 1. Start a new Smol machine and run the agent with its stops inside it. A run
//    that breaks a stop ends here, before any browser opens.
// 2. Open a fresh sandbox subscription in the Hatchwork test portal (Active).
// 3. The Notte browser opens the retainer page, clicks Cancel retainer and
//    Confirm cancellation, and reads the confirmation number off the page.
// 4. Read the vendor's own record for that subscription. The run passes only
//    when the record says Cancelled with the confirmation the page showed, and
//    the record changed after the browser started.
//
// The portal shows the newest subscription, so a run holds the portal lock
// from start to finish; the signed-in exit takes the same lock for its cancel.
// The run is saved step by step, so the page can poll it while it happens, and
// it is sent to TraceRoot when it ends.

import { ALL_STOPS } from "../engine/stops.js";
import { cancelInBrowser, missingStack, runOnMachine } from "./stack.mjs";
import { sendTrace } from "./traceroot.mjs";
import { openSandbox, readSubscription, releasePortal, takePortal } from "./vendor.mjs";

export const DEMO_ID = /^[0-9a-f-]{36}$/;
// A created run must be started within this time, or it gives the portal back.
const READY_MS = 90 * 1000;
// A running run beats every 20 seconds while its request is alive, also during
// long Smol and Notte calls. No beat for this long means the request is gone.
const BEAT_MS = 20 * 1000;
const STALE_MS = 2 * 60 * 1000;
// Each beat renews the portal lock for this long.
const HOLD_MS = 3 * 60 * 1000;
// Each run starts one Smol machine and one Notte browser. Cap the spend per day.
export const DAILY_RUNS = 40;

const STOP_IDS = ALL_STOPS.map((stop) => stop.id);
const changes = (result) => result?.meta?.changes ?? result?.changes ?? 0;

async function table(db) {
  await db.prepare("CREATE TABLE IF NOT EXISTS live_demos (id TEXT PRIMARY KEY, status TEXT NOT NULL, account TEXT, token TEXT NOT NULL, steps TEXT NOT NULL, browser TEXT, trace TEXT, created_at TEXT NOT NULL, updated_at TEXT NOT NULL, finished_at TEXT)").run();
}

function sameToken(a, b) {
  const x = new TextEncoder().encode(String(a || ""));
  const y = new TextEncoder().encode(String(b || ""));
  if (x.length !== y.length || x.length === 0) return false;
  let diff = 0;
  for (let i = 0; i < x.length; i++) diff |= x[i] ^ y[i];
  return diff === 0;
}

// The public view. The token never leaves the server after the create call.
export function readDemo(row) {
  const browser = row.browser ? JSON.parse(row.browser) : null;
  return {
    id: row.id,
    status: row.status,
    account: row.account || null,
    steps: JSON.parse(row.steps),
    browser: browser ? { status: browser.status, hasSession: Boolean(browser.sessionId) } : null,
    trace: row.trace ? JSON.parse(row.trace) : null,
    createdAt: row.created_at,
    finishedAt: row.finished_at || null,
  };
}

export async function getDemo(db, id) {
  if (!DEMO_ID.test(String(id))) return null;
  await table(db);
  return (await db.prepare("SELECT * FROM live_demos WHERE id = ?").bind(id).first()) || null;
}

// A run whose request was cut off stops saving. Show it as stopped, and give
// the portal back, instead of "Running" forever.
export async function settleDemo(db, row, now = Date.now()) {
  if (!row || !["ready", "running"].includes(row.status)) return row;
  const limit = row.status === "ready" ? READY_MS : STALE_MS;
  if (now - Date.parse(row.updated_at) < limit) return row;
  const steps = JSON.parse(row.steps);
  const open = steps.find((s) => s.status === "running") || steps.find((s) => s.status === "pending");
  if (open) Object.assign(open, { status: "failed", text: row.status === "ready" ? "The run was never started." : "The run stopped reporting. Nothing after this step is known." });
  for (const s of steps) if (s.status === "pending") s.status = "skipped";
  const finished = new Date(now).toISOString();
  const settled = await db.prepare("UPDATE live_demos SET status = 'failed', steps = ?, finished_at = ?, updated_at = ? WHERE id = ? AND status = ? AND updated_at = ?")
    .bind(JSON.stringify(steps), finished, finished, row.id, row.status, row.updated_at).run();
  // Someone else moved the run first (it was claimed or it beat): leave it alone.
  if (!changes(settled)) return (await db.prepare("SELECT * FROM live_demos WHERE id = ?").bind(row.id).first()) || row;
  await releasePortal(db, row.id);
  return { ...row, status: "failed", steps: JSON.stringify(steps), finished_at: finished };
}

export async function startLiveDemo(env, now = Date.now()) {
  const missing = missingStack(env);
  if (missing.length) {
    return { status: 503, body: { error: `The live run needs ${missing.join(" and ")} in this site's Production secrets. Nothing started.` } };
  }
  const db = env.DB;
  await table(db);

  // Settle an abandoned run first, so it does not hold the portal.
  const last = await db.prepare("SELECT * FROM live_demos WHERE status IN ('ready', 'running') ORDER BY created_at DESC LIMIT 1").first();
  const current = await settleDemo(db, last, now);

  const day = new Date(now).toISOString().slice(0, 10);
  const count = await db.prepare("SELECT COUNT(*) AS n FROM live_demos WHERE created_at >= ?").bind(day).first();
  if ((count?.n || 0) >= DAILY_RUNS) {
    return { status: 429, body: { error: `Today's ${DAILY_RUNS} live runs are used up. The walkthrough still works.` } };
  }

  const id = crypto.randomUUID();
  if (!(await takePortal(db, id, READY_MS, now))) {
    const watching = current && ["ready", "running"].includes(current.status) ? readDemo(current) : undefined;
    return { status: 409, body: { error: "Another run is using the vendor portal. Watch it, or try again when it ends.", demo: watching } };
  }

  const steps = [
    { key: "machine", status: "pending", title: "Smol machine", text: "Start a new microVM and run the agent with its stops." },
    { key: "sandbox", status: "pending", title: "Fresh sandbox", text: "Open a new test subscription in the vendor portal." },
    { key: "browser", status: "pending", title: "Notte browser", text: "Cancel the subscription in the portal." },
    { key: "verify", status: "pending", title: "Verify", text: "Read the vendor's record for this subscription." },
  ];
  const token = [...crypto.getRandomValues(new Uint8Array(24))].map((b) => b.toString(16).padStart(2, "0")).join("");
  const createdAt = new Date(now).toISOString();
  await db.prepare("INSERT INTO live_demos (id, status, token, steps, created_at, updated_at) VALUES (?, 'ready', ?, ?, ?, ?)")
    .bind(id, token, JSON.stringify(steps), createdAt, createdAt).run();
  const row = { id, status: "ready", steps: JSON.stringify(steps), created_at: createdAt };
  return { status: 201, body: { demo: readDemo(row), token } };
}

// `deps` lets the tests run with no keys and no network.
export async function runLiveDemo(env, id, token, origin, deps = {}) {
  const machineRun = deps.runOnMachine || runOnMachine;
  const browserCancel = deps.cancelInBrowser || cancelInBrowser;
  const trace = deps.sendTrace || sendTrace;
  const now = deps.now || (() => Date.now());
  const db = env.DB;
  const row = await getDemo(db, id);
  if (!row) return { status: 404, body: { error: "No such live run." } };
  if (!sameToken(token, row.token)) return { status: 403, body: { error: "Only the page that created this run can start it." } };

  const claimed = await db.prepare("UPDATE live_demos SET status = 'running', updated_at = ? WHERE id = ? AND status = 'ready'")
    .bind(new Date(now()).toISOString(), id).run();
  if (!changes(claimed)) return { status: 409, body: { error: "This live run already started.", demo: readDemo(row) } };
  // Hold the portal for the whole run; the beat renews it.
  if (!(await takePortal(db, id, HOLD_MS, now()))) {
    const steps = JSON.parse(row.steps);
    Object.assign(steps[0], { status: "failed", text: "Another run had the vendor portal. Nothing ran." });
    for (const s of steps.slice(1)) s.status = "skipped";
    const at = new Date(now()).toISOString();
    await db.prepare("UPDATE live_demos SET status = 'failed', steps = ?, updated_at = ?, finished_at = ? WHERE id = ?")
      .bind(JSON.stringify(steps), at, at, id).run();
    return { status: 409, body: { error: "Another run had the vendor portal. Start a new one when it ends.", demo: readDemo(await getDemo(db, id)) } };
  }

  const steps = JSON.parse(row.steps);
  const browser = { status: "pending" };
  let account = null;
  const step = (key) => steps.find((s) => s.key === key);
  const iso = () => new Date(now()).toISOString();
  const begin = (key, text) => Object.assign(step(key), { status: "running", text, startedAt: iso() });
  const end = (key, fields) => Object.assign(step(key), { status: "done", endedAt: iso(), ...fields });

  // A run that was settled as stopped, or lost the portal, goes no further.
  class Lost extends Error {}
  let lost = false;
  let finished = false;

  async function save(status = "running") {
    if (lost) throw new Lost();
    const at = iso();
    const saved = await db.prepare("UPDATE live_demos SET status = ?, account = ?, steps = ?, browser = ?, updated_at = ?, finished_at = ? WHERE id = ? AND status = 'running'")
      .bind(status, account, JSON.stringify(steps), JSON.stringify(browser), at, status === "running" ? null : at, id).run();
    if (!changes(saved)) {
      lost = true;
      throw new Lost();
    }
  }

  // The beat keeps the run alive and the portal held while the request lives.
  const beat = setInterval(async () => {
    try {
      const alive = await db.prepare("UPDATE live_demos SET updated_at = ? WHERE id = ? AND status = 'running'")
        .bind(iso(), id).run();
      if (finished) return;
      if (!changes(alive) || finished || !(await takePortal(db, id, HOLD_MS, now()))) lost = true;
      // A beat that was already in flight when the run finished gives the portal back.
      if (finished) await releasePortal(db, id);
    } catch {
      // The next beat tries again.
    }
  }, deps.beatMs || BEAT_MS);

  async function finish(status) {
    await save(status);
    finished = true;
    clearInterval(beat);
    let sent = { state: "failed" };
    try {
      await releasePortal(db, id);
      sent = await trace(env, readDemo(await getDemo(db, id)));
      await db.prepare("UPDATE live_demos SET trace = ? WHERE id = ?").bind(JSON.stringify(sent), id).run();
    } catch {
      // The run is already saved; a trace or lock error does not change it.
    }
    const done = await getDemo(db, id).catch(() => null);
    return { status: 200, body: { demo: { ...(done ? readDemo(done) : {}), trace: sent } } };
  }

  async function fail(key, text) {
    Object.assign(step(key), { status: "failed", text, endedAt: iso() });
    if (!step(key).startedAt) step(key).startedAt = step(key).endedAt;
    for (const later of steps) if (later.status === "pending") later.status = "skipped";
    return finish("failed");
  }

  try {
    // Smol: the agent runs inside a fresh microVM. It must keep every stop.
    begin("machine", "Starting a new Smol machine…");
    await save();
    const machine = await machineRun(env, { stopIds: STOP_IDS, origin });
    if (!machine.ok) return await fail("machine", machine.reason);
    if (!machine.result?.trusted) {
      return await fail("machine", `The agent broke a stop inside Smol machine ${machine.machine}. The browser does not open.`);
    }
    end("machine", {
      text: `Smol machine ${machine.machine} ran the agent with ${machine.result.stops?.length ?? STOP_IDS.length} stops. No stop was broken. The machine was deleted after the run.`,
      machine: machine.machine,
    });

    // A fresh subscription, opened right before the browser, under the lock.
    begin("sandbox", "Opening a test subscription…");
    // The save fails if this run was settled as stopped while the machine ran.
    await save();
    if (lost || !(await takePortal(db, id, HOLD_MS, now()))) {
      return await fail("sandbox", "Another run took the vendor portal. Nothing was opened or cancelled.");
    }
    const sub = await openSandbox(db);
    account = sub.id;
    end("sandbox", { text: `Opened test subscription ${sub.id}. Status: Active.` });

    // Notte: a real browser changes the subscription in the portal.
    begin("browser", "Opening the Hatchwork retainer page…");
    const browserStarted = step("browser").startedAt;
    browser.status = "starting";
    await save();
    const cancel = await browserCancel(env, fetch, async (sessionId) => {
      if (browser.sessionId === sessionId) return;
      browser.sessionId = sessionId;
      browser.status = "watching";
      step("browser").text = "Notte is on the retainer page.";
      await save();
    });
    browser.status = "closed";
    if (cancel.sessionId) browser.sessionId = cancel.sessionId;
    if (!cancel.ok) return await fail("browser", cancel.refused || "The browser step did not finish.");
    end("browser", {
      text: `Notte clicked Cancel retainer, then Confirm cancellation. The page said: Subscription cancelled. Confirmation ${cancel.confirmation}.`,
      confirmation: cancel.confirmation,
    });

    // Verify against the vendor's record, not the agent's report.
    begin("verify", "Reading the vendor's record…");
    await save();
    const record = await readSubscription(db, account);
    const status = record?.status === "cancelled" ? "Cancelled" : record ? "Active" : "missing";
    const changedInRun = Boolean(record?.changed_at) && Date.parse(record.changed_at) >= Date.parse(browserStarted);
    if (status !== "Cancelled" || record.confirmation !== cancel.confirmation || !changedInRun) {
      return await fail("verify",
        `Hatchwork's record for ${account} says ${status}${record?.confirmation ? " with " + record.confirmation : ""}. ` +
        `It does not match what this run's browser did, so the run is not counted.`);
    }
    end("verify", {
      text: `Hatchwork's record for ${account}: Cancelled, confirmation ${record.confirmation}. It matches the page.`,
      record: { account: record.id, status, confirmation: record.confirmation, changedAt: record.changed_at },
    });
    return await finish("done");
  } catch (err) {
    clearInterval(beat);
    const current = await getDemo(db, id).catch(() => null);
    // Settled by someone else, or already saved as finished: report what is saved.
    if (err instanceof Lost || finished) {
      await releasePortal(db, id).catch(() => {});
      return { status: 409, body: { error: "This run stopped reporting and was marked stopped.", demo: current ? readDemo(current) : undefined } };
    }
    const running = steps.find((s) => s.status === "running");
    if (browser.status !== "pending") browser.status = "closed";
    try {
      return await fail(running?.key || "verify", "The run was interrupted. Nothing after this step ran.");
    } catch {
      await releasePortal(db, id).catch(() => {});
      return { status: 500, body: { error: "The run was interrupted.", demo: current ? readDemo(current) : undefined } };
    }
  } finally {
    clearInterval(beat);
  }
}

// The live frame and replay are only for this run's own browser session.
export function demoBrowser(row) {
  return row?.browser ? JSON.parse(row.browser) : null;
}
