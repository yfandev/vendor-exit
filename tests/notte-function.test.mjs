import test from "node:test";
import assert from "node:assert/strict";

import { callFunction, hasFunction, missingKey } from "../runner/notte-function.mjs";

async function withEnv(fn, overrides = {}) {
  const env = {
    NOTTE_API_KEY: "test-key",
    NOTTE_FUNCTION_ID: "function_abc",
    NOTTE_API_BASE: undefined,
    ...overrides,
  };
  const saved = Object.fromEntries(Object.keys(env).map((key) => [key, process.env[key]]));
  const setEnv = (values) => {
    for (const [key, value] of Object.entries(values)) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  };
  setEnv(env);
  try {
    return await fn();
  } finally {
    setEnv(saved);
  }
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

test("a closed run that returned a refusal is not ok", () =>
  withEnv(async () => {
    const fake = async () => ({
      ok: true,
      json: async () => ({
        status: "closed",
        result: { ok: false, refused: "No approval.", pageText: "" },
        function_run_id: "run_3",
      }),
    });
    const out = await callFunction("pay", { amount: 4800 }, fake);
    assert.equal(out.ok, false);
    assert.equal(out.refused, "No approval.");
    assert.equal(out.runId, "run_3");
  }));

test("normalizes a configured base and encodes the function ID as one segment", () =>
  withEnv(async () => {
    const fake = async (url) => {
      assert.equal(url, "https://notte.example/functions/function%20name/runs/start");
      return { ok: true, json: async () => ({ status: "closed", result: { ok: true } }) };
    };
    await callFunction("quote", {}, fake);
  }, { NOTTE_API_BASE: "https://notte.example/", NOTTE_FUNCTION_ID: "function name" }));

test("no key means no request", () =>
  withEnv(async () => {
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
  }, { NOTTE_API_KEY: undefined }));
