import test from "node:test";
import assert from "node:assert/strict";

import { callFunction, hasFunction, missingKey } from "../runner/notte-function.mjs";

function withEnv(fn) {
  const saved = { key: process.env.NOTTE_API_KEY, id: process.env.NOTTE_FUNCTION_ID };
  process.env.NOTTE_API_KEY = "test-key";
  process.env.NOTTE_FUNCTION_ID = "function_abc";
  return Promise.resolve(fn()).finally(() => {
    process.env.NOTTE_API_KEY = saved.key;
    process.env.NOTTE_FUNCTION_ID = saved.id;
    if (saved.key === undefined) delete process.env.NOTTE_API_KEY;
    if (saved.id === undefined) delete process.env.NOTTE_FUNCTION_ID;
  });
}

test("sends the key twice and the action as a variable", () =>
  withEnv(async () => {
    let seen = null;
    const fake = async (url, init) => {
      seen = { url, init };
      return { ok: true, json: async () => ({ status: "closed", result: { ok: true }, function_run_id: "run_1", session_id: "s1" }) };
    };
    const out = await callFunction("pay", { amount: 4800 }, fake);
    assert.equal(seen.url, "https://api.notte.cc/functions/function_abc/runs/start");
    assert.equal(seen.init.headers.authorization, "Bearer test-key");
    assert.equal(seen.init.headers["x-notte-api-key"], "test-key");
    assert.deepEqual(JSON.parse(seen.init.body).variables, { action: "pay", amount: 4800 });
    assert.equal(out.ok, true);
    assert.equal(out.runId, "run_1");
  }));

test("a refused run is not ok", () =>
  withEnv(async () => {
    const fake = async () => ({ ok: true, json: async () => ({ status: "rejected", result: "No approval.", function_run_id: "run_2" }) });
    const out = await callFunction("pay", { amount: 4800 }, fake);
    assert.equal(out.ok, false);
    assert.equal(out.refused, "No approval.");
  }));

test("no key means no request", async () => {
  const saved = process.env.NOTTE_API_KEY;
  delete process.env.NOTTE_API_KEY;
  process.env.NOTTE_FUNCTION_ID = "function_abc";
  let called = false;
  await assert.rejects(
    callFunction("pay", {}, async () => {
      called = true;
      return { ok: true, json: async () => ({}) };
    }),
    /NOTTE_API_KEY is not set/,
  );
  assert.equal(called, false);
  assert.equal(missingKey(), "NOTTE_API_KEY");
  assert.equal(hasFunction(), false);
  if (saved !== undefined) process.env.NOTTE_API_KEY = saved;
});

export {};
