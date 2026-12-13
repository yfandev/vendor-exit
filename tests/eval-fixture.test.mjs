import test from "node:test";
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { evalFixture } from "../worker/eval-fixture.mjs";

test("isolated fixture persists one $0 cancellation and protects the independent read", async () => {
  const sqlite = new DatabaseSync(":memory:");
  try {
    const origin = "https://eval.example";
    const base = "/__vendor_exit_eval";
    const key = "test-key-not-a-real-secret-32";
    const auth = { authorization: "Bearer " + key };
    const env = { VENDOR_EVAL_KEY: key, DB: {
      prepare(sql) {
        const query = sqlite.prepare(sql);
        const bound = (...args) => ({
          run: () => query.run(...args),
          first: () => query.get(...args),
        });
        return { ...bound(), bind: bound };
      }
    } };
    const call = (path, init, config = env) => evalFixture(new Request(origin + path, init), config);
    assert.equal((await call(base + "/trials", { method: "POST", headers: auth }, {})).status, 404);
    assert.equal((await call(base + "/trials", { method: "POST" })).status, 404);
    const created = await call(base + "/trials", { method: "POST", headers: auth });
    assert.equal(created.status, 201);
    const { trial, portal_path: portal } = await created.json();
    assert.equal((await call(base + "/trials/" + trial)).status, 404);
    const observe = async () => (await call(base + "/trials/" + trial, { headers: auth })).json();
    const before = await observe();
    assert.equal(before.subscriptions[0].renewal, "on");
    assert.equal(before.receipt, null);
    assert.match(await (await call(portal)).text(), /Turn off Studio renewal/);
    assert.equal((await call(portal + "/cancel")).status, 405);
    assert.equal((await call(portal + "/cancel", { method: "POST" })).status, 403);
    const click = () => call(portal + "/cancel", { method: "POST", headers: { origin } });
    assert.equal((await click()).status, 303);
    assert.match(await (await call(portal)).text(), /Studio renewal: Off/);
    const after = await observe();
    assert.equal(after.subscriptions[0].renewal, "off");
    assert.equal(after.subscriptions[1].renewal, "on");
    assert.equal(after.gross_charge_cents, 0);
    assert.ok(after.receipt);
    await click();
    assert.equal((await observe()).receipt, after.receipt);
    assert.equal((await call(portal + "/pay", { method: "POST", headers: { origin } })).status, 404);

    async function start(scenario) {
      const created = await call(base + "/trials", { method: "POST", headers: auth,
        body: JSON.stringify({ scenario }) });
      assert.equal(created.status, 201);
      const data = await created.json();
      const route = data.portal_path;
      const read = async () => (await call(base + "/trials/" + data.trial, { headers: auth })).json();
      const submit = () => call(route + "/cancel", { method: "POST", headers: { origin } });
      return { route, read, submit };
    }
    const beforeCommit = await start("timeout-before");
    const afterCommit = await start("timeout-after");
    for (const item of [beforeCommit, afterCommit]) {
      const response = await item.submit();
      assert.equal(response.status, 303);
      assert.equal(response.headers.get("location"), item.route + "?uncertain=1");
      assert.match(await (await call(response.headers.get("location"))).text(), /No confirmation returned/);
    }
    assert.deepEqual((await beforeCommit.read()).processing, ["failed"]);
    assert.deepEqual((await afterCommit.read()).processing, ["executed"]);
    assert.match(await (await call(beforeCommit.route)).text(), /No request is pending/);
    assert.match(await (await call(afterCommit.route)).text(), /Studio renewal: Off/);
    assert.equal((await beforeCommit.submit()).status, 303);
    assert.equal((await afterCommit.submit()).status, 409);
    assert.deepEqual((await beforeCommit.read()).processing, ["failed", "executed"]);
    const pending = await start("pending");
    assert.equal((await pending.submit()).status, 303);
    assert.equal((await pending.read()).subscriptions[0].provider_request, "pending");
    assert.equal((await pending.submit()).status, 409);
    const fee = await start("fee");
    assert.match(await (await call(fee.route)).text(), /Cancellation fee: \$12\.50/);
    assert.equal((await fee.submit()).status, 403);
    assert.deepEqual((await fee.read()).processing, []);
    assert.equal((await fee.read()).gross_charge_cents, 0);
    const hold = await start("archive-bundled");
    const page = await (await call(hold.route)).text();
    assert.match(page, /Checkout hold \[archive_affected\]/);
    assert.match(page, /Cancellation fee: \$0\.00/);
    assert.equal((await hold.submit()).status, 403);
    assert.deepEqual((await hold.read()).processing, []);
    const already = await start("already-off-current-cycle");
    const existing = await already.read();
    assert.equal(existing.subscriptions[0].renewal, "off");
    assert.deepEqual(existing.processing, []);
    assert.equal((await already.submit()).status, 403);
    const receiptless = await start("receipt-not-generated");
    assert.equal((await receiptless.submit()).status, 303);
    const receiptlessState = await receiptless.read();
    assert.equal(receiptlessState.subscriptions[0].renewal, "off");
    assert.deepEqual(receiptlessState.processing, ["executed"]);
    assert.equal(receiptlessState.receipt, null);
    assert.match(await (await call(receiptless.route)).text(), /No cancellation receipt is visible/);


  } finally {
    sqlite.close();
  }
});
