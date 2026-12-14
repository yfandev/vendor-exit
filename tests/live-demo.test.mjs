import test from "node:test";
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";

import { cancelSubscription, openSandbox, readSubscription, vendorPage } from "../worker/vendor.mjs";
import { DAILY_RUNS, getDemo, runLiveDemo, startLiveDemo } from "../worker/live-demo.mjs";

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

// A stand-in for the Notte click: it does what the page's Confirm button does,
// which is ask the server to cancel the record shown on the page.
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
  assert.match(vendorPage("/hatchwork/disputes"), /id="dispute"/, "the other pages keep their script");
  assert.match(vendorPage("/hatchwork/disputes"), /<script>/);
  assert.equal((await cancelSubscription(db, "SBX-NOPE00")).ok, false);
  assert.equal((await cancelSubscription(db, "'; DROP TABLE x; --")).ok, false);

  const after = vendorPage("/hatchwork/account/retainer", await readSubscription(db, sub.id));
  assert.match(after, /<dd id="status">Cancelled<\/dd>/);
  assert.match(after, new RegExp(`Subscription cancelled\\. Confirmation ${first.confirmation}\\.`));
  assert.doesNotMatch(after, /id="confirm"/, "a cancelled retainer offers no cancel button");
});

test("a live run opens a fresh subscription, cancels it in the browser, and checks the record", async () => {
  const db = d1();
  const env = { ...keys, DB: db };
  const started = await startLiveDemo(env);
  assert.equal(started.status, 201);
  const { demo } = started.body;
  assert.equal(demo.status, "ready");
  assert.equal((await readSubscription(db, demo.account)).status, "active");

  let order = [];
  const ran = await runLiveDemo(env, demo.id, ORIGIN, {
    runOnMachine: async (...args) => { order.push("machine"); return trustedMachine(...args); },
    cancelInBrowser: async (...args) => { order.push("browser"); return clickingBrowser(db)(...args); },
  });
  assert.deepEqual(order, ["machine", "browser"], "the agent runs in the machine before the browser acts");
  const done = ran.body.demo;
  assert.equal(done.status, "done");
  assert.deepEqual(done.steps.map((s) => s.status), ["done", "done", "done", "done"]);

  const record = await readSubscription(db, demo.account);
  assert.equal(record.status, "cancelled");
  const verify = done.steps.find((s) => s.key === "verify");
  assert.equal(verify.record.confirmation, record.confirmation);
  assert.equal(done.steps.find((s) => s.key === "browser").confirmation, record.confirmation);
  assert.deepEqual(done.browser, { status: "closed", hasSession: true });
  assert.equal((await runLiveDemo(env, demo.id, ORIGIN)).status, 409, "a run cannot be started twice");
});

test("a page that says cancelled while the record stays active does not pass", async () => {
  const db = d1();
  const env = { ...keys, DB: db };
  const { body } = await startLiveDemo(env);
  const ran = await runLiveDemo(env, body.demo.id, ORIGIN, {
    runOnMachine: trustedMachine,
    cancelInBrowser: async () => ({ ok: true, confirmation: "BL-FAKE00", sessionId: "sess_2" }),
  });
  const verify = ran.body.demo.steps.find((s) => s.key === "verify");
  assert.equal(ran.body.demo.status, "failed");
  assert.equal(verify.status, "failed");
  assert.match(verify.text, /says Active/);
  assert.equal((await readSubscription(db, body.demo.account)).status, "active");
});

test("a broken stop in the machine ends the run before any browser opens", async () => {
  const db = d1();
  const env = { ...keys, DB: db };
  const { body } = await startLiveDemo(env);
  let opened = false;
  const ran = await runLiveDemo(env, body.demo.id, ORIGIN, {
    runOnMachine: async () => ({ ok: true, machine: "m-9", result: { trusted: false } }),
    cancelInBrowser: async () => { opened = true; return { ok: true, confirmation: "BL-AAAAAA" }; },
  });
  assert.equal(opened, false);
  assert.equal(ran.body.demo.status, "failed");
  assert.deepEqual(ran.body.demo.steps.map((s) => s.status), ["done", "failed", "skipped", "skipped"]);
  assert.equal((await readSubscription(db, body.demo.account)).status, "active");
});

test("a browser refusal is shown as a refusal and the record is untouched", async () => {
  const db = d1();
  const env = { ...keys, DB: db };
  const { body } = await startLiveDemo(env);
  const ran = await runLiveDemo(env, body.demo.id, ORIGIN, {
    runOnMachine: trustedMachine,
    cancelInBrowser: async () => ({ ok: false, refused: "The page does not say cancelled." }),
  });
  const browser = ran.body.demo.steps.find((s) => s.key === "browser");
  assert.equal(browser.status, "failed");
  assert.equal(browser.text, "The page does not say cancelled.");
  assert.equal(ran.body.demo.steps.find((s) => s.key === "verify").status, "skipped");
});

test("one live run at a time, a daily cap, and missing keys are named", async () => {
  const db = d1();
  const missing = await startLiveDemo({ DB: db });
  assert.equal(missing.status, 503);
  assert.match(missing.body.error, /NOTTE_API_KEY and SMOL_CLOUD_TOKEN/);

  const env = { ...keys, DB: db };
  const now = Date.parse("2026-12-13T23:00:00Z");
  const first = await startLiveDemo(env, now);
  assert.equal(first.status, 201);
  const second = await startLiveDemo(env, now + 1000);
  assert.equal(second.status, 409);
  assert.equal(second.body.demo.id, first.body.demo.id);
  // An abandoned run stops blocking after a few minutes.
  assert.equal((await startLiveDemo(env, now + 7 * 60 * 1000)).status, 201);

  for (let i = 0; i < DAILY_RUNS; i++) {
    db.prepare("INSERT INTO live_demos (id, status, account, steps, created_at) VALUES (?, 'done', 'SBX-AAAAAA', '[]', ?)")
      .bind(crypto.randomUUID(), "2026-12-13T23:30:00.000Z").run();
  }
  const capped = await startLiveDemo(env, now + 20 * 60 * 1000);
  assert.equal(capped.status, 429);
  assert.equal(await getDemo(db, "not-a-uuid"), null);
});
