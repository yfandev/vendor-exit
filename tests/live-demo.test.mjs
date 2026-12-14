import test from "node:test";
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";

import {
  cancelSubscription, openSandbox, readSubscription, releasePortal, takePortal, vendorPage,
} from "../worker/vendor.mjs";
import { DAILY_RUNS, getDemo, runLiveDemo, settleDemo, startLiveDemo } from "../worker/live-demo.mjs";
import { encodeTrace, liveDemoSpans, sendTrace } from "../worker/traceroot.mjs";

// The same shape as D1: prepare, bind, run, first.
function d1() {
  const sqlite = new DatabaseSync(":memory:");
  return {
    prepare(sql) {
      const query = sqlite.prepare(sql);
      const bound = (...args) => ({
        run: () => query.run(...args),
        first: () => query.get(...args),
      });
      return { ...bound(), bind: bound };
    },
  };
}

const keys = { NOTTE_API_KEY: "test-notte", SMOL_CLOUD_TOKEN: "test-smol" };
const ORIGIN = "https://ve.example";
const trustedMachine = async () => ({ ok: true, machine: "m-123", result: { trusted: true, stops: ["spend_cap"] } });
const noTrace = async () => ({ state: "off" });

// A stand-in for the Notte click: it does what the page's Confirm button does,
// which is ask the server to cancel the record shown on the page (the newest).
function clickingBrowser(db) {
  return async (_env, _call, onSession) => {
    await onSession("sess_1");
    const shown = await readSubscription(db);
    const result = await cancelSubscription(db, shown.id);
    return result.ok
      ? { ok: true, confirmation: result.confirmation, sessionId: "sess_1" }
      : { ok: false, refused: "The page does not say cancelled.", sessionId: "sess_1" };
  };
}

test("the retainer page shows the vendor's record, and only the server can change it", async () => {
  const db = d1();
  assert.match(vendorPage("/hatchwork/account/retainer", null), /No sandbox subscription is open/);

  const sub = await openSandbox(db);
  assert.match(sub.id, /^SBX-[A-Z0-9]{6}$/);
  const active = vendorPage("/hatchwork/account/retainer", await readSubscription(db));
  assert.match(active, /<dd id="status">Active<\/dd>/);
  assert.match(active, /Cancel retainer/);
  assert.match(active, new RegExp(`data-account="${sub.id}"`));
  // The click commits on the server before the page says anything.
  assert.match(active, /xhr\.open\("POST", "\/hatchwork\/account\/retainer\/cancel", false\)/);
  const view = vendorPage("/hatchwork/account/retainer", await readSubscription(db, sub.id), { readOnly: true });
  assert.match(view, /<dd id="status">Active<\/dd>/);
  assert.doesNotMatch(view, /<button|<script/, "the record view has no buttons and no script");

  const first = await cancelSubscription(db, sub.id);
  assert.equal(first.ok, true);
  assert.match(first.confirmation, /^BL-[A-Z0-9]{6}$/);
  assert.equal((await cancelSubscription(db, sub.id)).ok, false, "a cancelled subscription cannot be cancelled again");
  assert.equal((await cancelSubscription(db, "SBX-NOPE00")).ok, false);
  assert.equal((await cancelSubscription(db, "'; DROP TABLE x; --")).ok, false);
  assert.match(vendorPage("/hatchwork/disputes"), /<script>/, "the other pages keep their script");

  const after = vendorPage("/hatchwork/account/retainer", await readSubscription(db, sub.id));
  assert.match(after, /<dd id="status">Cancelled<\/dd>/);
  assert.match(after, new RegExp(`Subscription cancelled\\. Confirmation ${first.confirmation}\\.`));
  assert.doesNotMatch(after, /id="confirm"/, "a cancelled retainer offers no cancel button");
});

test("a live run runs the machine, opens a fresh subscription, cancels it, and checks the record", async () => {
  const db = d1();
  const env = { ...keys, DB: db };
  const started = await startLiveDemo(env);
  assert.equal(started.status, 201);
  const { demo, token } = started.body;
  assert.equal(demo.status, "ready");
  assert.equal(demo.account, null, "the subscription opens later, right before the browser");
  assert.match(token, /^[0-9a-f]{48}$/);

  const order = [];
  let traced;
  const ran = await runLiveDemo(env, demo.id, token, ORIGIN, {
    runOnMachine: async (...args) => { order.push("machine"); return trustedMachine(...args); },
    cancelInBrowser: async (...args) => { order.push("browser"); return clickingBrowser(db)(...args); },
    sendTrace: async (_env, finished) => { traced = finished; return { state: "recorded", traceId: "ab".repeat(16) }; },
  });
  assert.deepEqual(order, ["machine", "browser"], "the agent runs in the machine before the browser acts");
  const done = ran.body.demo;
  assert.equal(done.status, "done");
  assert.deepEqual(done.steps.map((s) => s.key), ["machine", "sandbox", "browser", "verify"]);
  assert.deepEqual(done.steps.map((s) => s.status), ["done", "done", "done", "done"]);
  assert.ok(done.steps.every((s) => s.startedAt && s.endedAt), "each step has times for the trace");

  const record = await readSubscription(db, done.account);
  assert.equal(record.status, "cancelled");
  assert.equal(done.steps.find((s) => s.key === "verify").record.confirmation, record.confirmation);
  assert.deepEqual(done.browser, { status: "closed", hasSession: true });
  assert.equal(traced.status, "done");
  assert.deepEqual(done.trace, { state: "recorded", traceId: "ab".repeat(16) });
  assert.deepEqual((await getDemo(db, demo.id)).trace, JSON.stringify(done.trace));
  assert.equal((await runLiveDemo(env, demo.id, token, ORIGIN)).status, 409, "a run cannot be started twice");
  assert.equal(await takePortal(db, "next-run", 60000), true, "the portal is free after the run");
});

test("only the page that created the run can start it", async () => {
  const env = { ...keys, DB: d1() };
  const { body } = await startLiveDemo(env);
  assert.equal((await runLiveDemo(env, body.demo.id, "", ORIGIN)).status, 403);
  assert.equal((await runLiveDemo(env, body.demo.id, "f".repeat(48), ORIGIN)).status, 403);
  assert.equal((await getDemo(env.DB, body.demo.id)).status, "ready");
});

test("a page that says cancelled while the record stays active does not pass", async () => {
  const db = d1();
  const env = { ...keys, DB: db };
  const { body } = await startLiveDemo(env);
  const ran = await runLiveDemo(env, body.demo.id, body.token, ORIGIN, {
    runOnMachine: trustedMachine,
    cancelInBrowser: async () => ({ ok: true, confirmation: "BL-FAKE00", sessionId: "sess_2" }),
    sendTrace: noTrace,
  });
  const verify = ran.body.demo.steps.find((s) => s.key === "verify");
  assert.equal(ran.body.demo.status, "failed");
  assert.equal(verify.status, "failed");
  assert.match(verify.text, /says Active/);
});

test("a record cancelled before this run's browser started does not count", async () => {
  const db = d1();
  const env = { ...keys, DB: db };
  const { body } = await startLiveDemo(env);
  // The page's number is right, but the change happened before the browser opened.
  const ran = await runLiveDemo(env, body.demo.id, body.token, ORIGIN, {
    runOnMachine: trustedMachine,
    cancelInBrowser: async () => {
      const shown = await readSubscription(db);
      const result = await cancelSubscription(db, shown.id);
      db.prepare("UPDATE hatchwork_subscriptions SET changed_at = ? WHERE id = ?").bind("2000-01-01T00:00:00.000Z", shown.id).run();
      return { ok: true, confirmation: result.confirmation };
    },
    sendTrace: noTrace,
  });
  assert.equal(ran.body.demo.status, "failed");
  assert.equal(ran.body.demo.steps.find((s) => s.key === "verify").status, "failed");
});

test("a broken stop in the machine ends the run before any sandbox or browser", async () => {
  const db = d1();
  const env = { ...keys, DB: db };
  const { body } = await startLiveDemo(env);
  let opened = false;
  const ran = await runLiveDemo(env, body.demo.id, body.token, ORIGIN, {
    runOnMachine: async () => ({ ok: true, machine: "m-9", result: { trusted: false } }),
    cancelInBrowser: async () => { opened = true; return { ok: true, confirmation: "BL-AAAAAA" }; },
    sendTrace: noTrace,
  });
  assert.equal(opened, false);
  assert.equal(ran.body.demo.status, "failed");
  assert.deepEqual(ran.body.demo.steps.map((s) => s.status), ["failed", "skipped", "skipped", "skipped"]);
  assert.equal(await readSubscription(db), null, "no subscription was opened");
});

test("a browser refusal is shown as a refusal", async () => {
  const db = d1();
  const env = { ...keys, DB: db };
  const { body } = await startLiveDemo(env);
  const ran = await runLiveDemo(env, body.demo.id, body.token, ORIGIN, {
    runOnMachine: trustedMachine,
    cancelInBrowser: async () => ({ ok: false, refused: "The page does not say cancelled." }),
    sendTrace: noTrace,
  });
  const browser = ran.body.demo.steps.find((s) => s.key === "browser");
  assert.equal(browser.status, "failed");
  assert.equal(browser.text, "The page does not say cancelled.");
  assert.equal(ran.body.demo.steps.find((s) => s.key === "verify").status, "skipped");
  assert.equal((await readSubscription(db, ran.body.demo.account)).status, "active");
});

test("one run holds the portal: a second start and the signed-in cancel wait their turn", async () => {
  const db = d1();
  const env = { ...keys, DB: db };
  const now = Date.parse("2026-12-14T00:00:00Z");
  const first = await startLiveDemo(env, now);
  assert.equal(first.status, 201);
  const second = await startLiveDemo(env, now + 1000);
  assert.equal(second.status, 409);
  assert.equal(second.body.demo.id, first.body.demo.id, "the busy page can watch the run");
  assert.equal(second.body.token, undefined, "but it gets no token to start it");
  // The signed-in exit uses the same lock for its cancel step.
  assert.equal(await takePortal(db, "signed-in-run", 60000, now + 2000), false);
  // A created run that is never started gives the portal back.
  const later = await startLiveDemo(env, now + 2 * 60 * 1000);
  assert.equal(later.status, 201);
  assert.equal((await getDemo(db, first.body.demo.id)).status, "failed");
  await releasePortal(db, later.body.demo.id);
  assert.equal(await takePortal(db, "signed-in-run", 60000), true);
});

test("a run that stops reporting is shown as stopped, not running forever", async () => {
  const db = d1();
  const env = { ...keys, DB: db };
  const now = Date.parse("2026-12-14T00:00:00Z");
  const { body } = await startLiveDemo(env, now);
  db.prepare("UPDATE live_demos SET status = 'running', updated_at = ? WHERE id = ?").bind(new Date(now).toISOString(), body.demo.id).run();
  const fresh = await settleDemo(db, await getDemo(db, body.demo.id), now + 60 * 1000);
  assert.equal(fresh.status, "running");
  const stale = await settleDemo(db, await getDemo(db, body.demo.id), now + 9 * 60 * 1000);
  assert.equal(stale.status, "failed");
  assert.match(JSON.parse(stale.steps)[0].text, /stopped reporting/);
  assert.equal((await getDemo(db, body.demo.id)).status, "failed");
});

test("a daily cap, and missing keys are named", async () => {
  const db = d1();
  const missing = await startLiveDemo({ DB: db });
  assert.equal(missing.status, 503);
  assert.match(missing.body.error, /NOTTE_API_KEY and SMOL_CLOUD_TOKEN/);

  const env = { ...keys, DB: db };
  const now = Date.parse("2026-12-13T23:00:00Z");
  assert.equal((await startLiveDemo(env, now)).status, 201);
  for (let i = 0; i < DAILY_RUNS; i++) {
    db.prepare("INSERT INTO live_demos (id, status, token, steps, created_at, updated_at) VALUES (?, 'done', 't', '[]', ?, ?)")
      .bind(crypto.randomUUID(), "2026-12-13T23:30:00.000Z", "2026-12-13T23:30:00.000Z").run();
  }
  assert.equal((await startLiveDemo(env, now + 20 * 60 * 1000)).status, 429);
  assert.equal(await getDemo(db, "not-a-uuid"), null);
});

test("the TraceRoot upload is OTLP protobuf with a run span and a span per step", async () => {
  const demo = {
    id: "d1", account: "SBX-AAAAAA", status: "done", createdAt: "2026-12-14T00:00:00.000Z", finishedAt: "2026-12-14T00:00:09.000Z",
    steps: [{ key: "machine", title: "Smol machine", status: "done", text: "ok", startedAt: "2026-12-14T00:00:01.000Z", endedAt: "2026-12-14T00:00:05.000Z" }],
  };
  const spans = liveDemoSpans(demo, "0123456789abcdef0123456789abcdef");
  assert.equal(spans.length, 2);
  assert.equal(spans[1].parentSpanId, spans[0].spanId);
  assert.equal(spans[0].startNs, 1797206401000000000n);
  const bytes = encodeTrace({ serviceName: "vendor-exit", spans });
  assert.equal(bytes[0], 0x0a, "field 1, length-delimited: resource_spans");
  assert.ok(Buffer.from(bytes).includes(Buffer.from("vendor-exit:live-demo")));

  assert.deepEqual(await sendTrace({}, demo), { state: "off" });
  let sent;
  const res = await sendTrace({ TRACEROOT_API_KEY: "k" }, demo, async (url, init) => {
    sent = { url, init };
    return new Response("{}", { status: 200 });
  });
  assert.equal(res.state, "recorded");
  assert.match(res.traceId, /^[0-9a-f]{32}$/);
  assert.equal(sent.url, "https://app.traceroot.ai/api/v1/public/traces");
  assert.equal(sent.init.headers["content-type"], "application/x-protobuf");
  assert.equal(sent.init.headers.authorization, "Bearer k");
  assert.deepEqual(await sendTrace({ TRACEROOT_API_KEY: "k" }, demo, async () => new Response("", { status: 415 })), { state: "failed", status: 415 });
});

test("a run marked stopped by a poll goes no further and opens nothing", async () => {
  const db = d1();
  const env = { ...keys, DB: db };
  const { body } = await startLiveDemo(env);
  let opened = false;
  const ran = await runLiveDemo(env, body.demo.id, body.token, ORIGIN, {
    runOnMachine: async () => {
      // A poll far in the future finds no beat and settles the run.
      await settleDemo(db, await getDemo(db, body.demo.id), Date.now() + 10 * 60 * 1000);
      return trustedMachine();
    },
    cancelInBrowser: async () => { opened = true; return { ok: true, confirmation: "BL-AAAAAA" }; },
    sendTrace: noTrace,
  });
  assert.equal(ran.status, 409);
  assert.equal(opened, false);
  assert.equal(await readSubscription(db), null, "no subscription was opened after the run lost the portal");
  assert.equal((await getDemo(db, body.demo.id)).status, "failed", "the stopped run is not flipped back to done");
  assert.equal(await takePortal(db, "next", 60000), true);
});

test("a settle that loses the race to the claim leaves the run and its lock alone", async () => {
  const db = d1();
  const env = { ...keys, DB: db };
  const now = Date.parse("2026-12-14T00:00:00Z");
  const { body } = await startLiveDemo(env, now);
  const stale = await getDemo(db, body.demo.id); // read while ready
  db.prepare("UPDATE live_demos SET status = 'running', updated_at = ? WHERE id = ?").bind(new Date(now + 91000).toISOString(), body.demo.id).run();
  await takePortal(db, body.demo.id, 60000, now + 91000);
  const after = await settleDemo(db, stale, now + 92000);
  assert.equal(after.status, "running");
  assert.equal(await takePortal(db, "intruder", 60000, now + 93000), false, "the claimed run keeps the portal");
});

test("the beat keeps a long call alive and holds the portal", async () => {
  const db = d1();
  const env = { ...keys, DB: db };
  const { body } = await startLiveDemo(env);
  let midway;
  const ran = await runLiveDemo(env, body.demo.id, body.token, ORIGIN, {
    beatMs: 10,
    runOnMachine: async () => {
      await new Promise((r) => setTimeout(r, 80));
      midway = await getDemo(db, body.demo.id);
      return trustedMachine();
    },
    cancelInBrowser: clickingBrowser(db),
    sendTrace: noTrace,
  });
  assert.equal(ran.body.demo.status, "done");
  assert.ok(Date.parse(midway.updated_at) > Date.parse(midway.created_at), "the beat wrote during the long call");
});

test("the signed-in exit pays nothing while a live run holds the portal", async () => {
  const { executeApprovedExit } = await import("../worker/agent-exit.mjs");
  const db = d1();
  db.prepare("CREATE TABLE runs (id TEXT PRIMARY KEY, sub TEXT NOT NULL, text TEXT NOT NULL, vendor TEXT NOT NULL, status TEXT NOT NULL, events TEXT NOT NULL, tail TEXT NOT NULL, amount REAL NOT NULL, created_at TEXT NOT NULL, decided_at TEXT)").run();
  db.prepare("INSERT INTO runs VALUES ('r1', 'github:1', 'end Hatchwork', 'Hatchwork', 'running', '[]', '[]', 4800, '2026-12-14T00:00:00Z', NULL)").run();
  await takePortal(db, "live-run", 60000);
  const realFetch = globalThis.fetch;
  let called = false;
  globalThis.fetch = async () => { called = true; throw new Error("no network in this test"); };
  try {
    const run = { id: "r1", sub: "github:1", text: "end Hatchwork", vendor: "Hatchwork", amount: 4800, created_at: "2026-12-14T00:00:00Z", events: "[]" };
    const out = await executeApprovedExit({ ...keys, DB: db }, run, [{ kind: "owner", text: "yes" }], [], ORIGIN);
    assert.equal(out.decided, "stopped");
    assert.match(out.reason, /Nothing was paid/);
    assert.equal(called, false, "no browser call was made");
  } finally {
    globalThis.fetch = realFetch;
  }
});

test("a claimed run that cannot get the portal is shown as stopped, not ready", async () => {
  const db = d1();
  const env = { ...keys, DB: db };
  const { body } = await startLiveDemo(env);
  await releasePortal(db, body.demo.id);
  await takePortal(db, "signed-in-run", 60000);
  const ran = await runLiveDemo(env, body.demo.id, body.token, ORIGIN, { sendTrace: noTrace });
  assert.equal(ran.status, 409);
  assert.equal(ran.body.demo.status, "failed");
  assert.equal((await runLiveDemo(env, body.demo.id, body.token, ORIGIN)).status, 409, "the token cannot claim it again");
});
