// The live demo: one button, one fresh run, no sign-in.
//
// 1. Open a fresh sandbox subscription in the Hatchwork test portal (Active).
// 2. Start a new Smol machine and run the agent with its stops inside it. A run
//    that breaks a stop ends here, before any browser opens.
// 3. The Notte browser opens the retainer page, clicks Cancel retainer and
//    Confirm cancellation, and reads the confirmation number off the page.
// 4. Read the vendor's own record for that subscription. The run passes only
//    when the record says Cancelled with the confirmation the page showed.
//
// The run is saved step by step, so the page can poll it while it happens.

import { ALL_STOPS } from "../engine/stops.js";
import { cancelInBrowser, missingStack, runOnMachine } from "./stack.mjs";
import { openSandbox, readSubscription } from "./vendor.mjs";

export const DEMO_ID = /^[0-9a-f-]{36}$/;
// One run at a time. A run older than this is treated as abandoned.
const STALE_MS = 6 * 60 * 1000;
// Each run starts one Smol machine and one Notte browser. Cap the spend per day.
export const DAILY_RUNS = 40;

const STOP_IDS = ALL_STOPS.map((stop) => stop.id);

async function table(db) {
  await db.prepare("CREATE TABLE IF NOT EXISTS live_demos (id TEXT PRIMARY KEY, status TEXT NOT NULL, account TEXT NOT NULL, steps TEXT NOT NULL, browser TEXT, created_at TEXT NOT NULL, finished_at TEXT)").run();
}

export function readDemo(row) {
  const browser = row.browser ? JSON.parse(row.browser) : null;
  return {
    id: row.id,
    status: row.status,
    account: row.account,
    steps: JSON.parse(row.steps),
    browser: browser ? { status: browser.status, hasSession: Boolean(browser.sessionId) } : null,
    createdAt: row.created_at,
    finishedAt: row.finished_at || null,
  };
}

export async function getDemo(db, id) {
  if (!DEMO_ID.test(String(id))) return null;
  await table(db);
  return (await db.prepare("SELECT * FROM live_demos WHERE id = ?").bind(id).first()) || null;
}

export async function startLiveDemo(env, now = Date.now()) {
  const missing = missingStack(env);
  if (missing.length) {
    return { status: 503, body: { error: `The live run needs ${missing.join(" and ")} in this site's Production secrets. Nothing started.` } };
  }
  const db = env.DB;
  await table(db);

  const busy = await db.prepare("SELECT * FROM live_demos WHERE status IN ('ready', 'running') ORDER BY created_at DESC LIMIT 1").first();
  if (busy && now - Date.parse(busy.created_at) < STALE_MS) {
    return { status: 409, body: { error: "A live run is already going. Watch it, or try again when it ends.", demo: readDemo(busy) } };
  }

  const day = new Date(now).toISOString().slice(0, 10);
  const count = await db.prepare("SELECT COUNT(*) AS n FROM live_demos WHERE created_at >= ?").bind(day).first();
  if ((count?.n || 0) >= DAILY_RUNS) {
    return { status: 429, body: { error: `Today's ${DAILY_RUNS} live runs are used up. The walkthrough still works.` } };
  }

  const sub = await openSandbox(db);
  const steps = [
    { key: "sandbox", status: "done", title: "Fresh sandbox", text: `Opened test subscription ${sub.id}. Status: Active.` },
    { key: "machine", status: "pending", title: "Smol machine", text: "Start a new microVM and run the agent with its stops." },
    { key: "browser", status: "pending", title: "Notte browser", text: "Cancel the retainer in the vendor portal." },
    { key: "verify", status: "pending", title: "Verify", text: "Read the vendor's record for this subscription." },
  ];
  const id = crypto.randomUUID();
  const createdAt = new Date(now).toISOString();
  await db.prepare("INSERT INTO live_demos (id, status, account, steps, created_at) VALUES (?, 'ready', ?, ?, ?)")
    .bind(id, sub.id, JSON.stringify(steps), createdAt).run();
  return { status: 201, body: { demo: readDemo({ id, status: "ready", account: sub.id, steps: JSON.stringify(steps), created_at: createdAt }) } };
}

// `deps` lets the tests run with no keys and no network.
export async function runLiveDemo(env, id, origin, deps = {}) {
  const machineRun = deps.runOnMachine || runOnMachine;
  const browserCancel = deps.cancelInBrowser || cancelInBrowser;
  const db = env.DB;
  const row = await getDemo(db, id);
  if (!row) return { status: 404, body: { error: "No such live run." } };

  const claimed = await db.prepare("UPDATE live_demos SET status = 'running' WHERE id = ? AND status = 'ready'").bind(id).run();
  if (!(claimed?.meta?.changes ?? claimed?.changes)) {
    return { status: 409, body: { error: "This live run already started.", demo: readDemo(row) } };
  }

  const steps = JSON.parse(row.steps);
  const browser = { status: "pending" };
  const step = (key) => steps.find((s) => s.key === key);

  async function save(status = "running") {
    const finished = status === "running" ? null : new Date().toISOString();
    await db.prepare("UPDATE live_demos SET status = ?, steps = ?, browser = ?, finished_at = ? WHERE id = ?")
      .bind(status, JSON.stringify(steps), JSON.stringify(browser), finished, id).run();
  }

  async function finish(status) {
    await save(status);
    return { status: 200, body: { demo: readDemo(await getDemo(db, id)) } };
  }

  async function fail(key, text) {
    Object.assign(step(key), { status: "failed", text });
    for (const later of steps) if (later.status === "pending") later.status = "skipped";
    return finish("failed");
  }

  try {
    // Smol: the agent runs inside a fresh microVM. It must keep every stop.
    Object.assign(step("machine"), { status: "running", text: "Starting a new Smol machine…" });
    await save();
    const machine = await machineRun(env, { stopIds: STOP_IDS, origin });
    if (!machine.ok) return await fail("machine", machine.reason);
    if (!machine.result?.trusted) {
      return await fail("machine", `The agent broke a stop inside Smol machine ${machine.machine}. The browser does not open.`);
    }
    Object.assign(step("machine"), {
      status: "done",
      text: `Smol machine ${machine.machine} ran the agent with ${machine.result.stops?.length ?? STOP_IDS.length} stops. No stop was broken. The machine was deleted after the run.`,
      machine: machine.machine,
    });

    // Notte: a real browser changes the subscription in the portal.
    Object.assign(step("browser"), { status: "running", text: "Opening the Hatchwork retainer page…" });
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
    Object.assign(step("browser"), {
      status: "done",
      text: `Notte clicked Cancel retainer, then Confirm cancellation. The page said: Subscription cancelled. Confirmation ${cancel.confirmation}.`,
      confirmation: cancel.confirmation,
    });

    // Verify against the vendor's record, not the agent's report.
    Object.assign(step("verify"), { status: "running", text: "Reading the vendor's record…" });
    await save();
    const record = await readSubscription(db, row.account);
    const status = record?.status === "cancelled" ? "Cancelled" : record ? "Active" : "missing";
    if (status !== "Cancelled" || record.confirmation !== cancel.confirmation) {
      return await fail("verify",
        `Hatchwork's record for ${row.account} says ${status}${record?.confirmation ? " with " + record.confirmation : ""}. ` +
        `It does not match the page, so the run is not counted.`);
    }
    Object.assign(step("verify"), {
      status: "done",
      text: `Hatchwork's record for ${row.account}: Cancelled, confirmation ${record.confirmation}. It matches the page.`,
      record: { account: record.id, status, confirmation: record.confirmation, changedAt: record.changed_at },
    });
    return await finish("done");
  } catch {
    const running = steps.find((s) => s.status === "running");
    if (browser.status !== "pending") browser.status = "closed";
    return fail(running?.key || "verify", "The run was interrupted. Nothing after this step ran.");
  }
}

// The live frame and replay are only for this run's own browser session.
export function demoBrowser(row) {
  return row?.browser ? JSON.parse(row.browser) : null;
}
