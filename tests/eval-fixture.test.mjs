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
  } finally {
    sqlite.close();
  }
});
