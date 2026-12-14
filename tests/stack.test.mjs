import { test } from "node:test";
import assert from "node:assert/strict";

import { cancelInBrowser, disputeInBrowser, missingStack, payInBrowser, runOnMachine } from "../worker/stack.mjs";
import { runAgent } from "../runner/machine-run.mjs";

const ENV = { NOTTE_API_KEY: "nk", SMOL_CLOUD_TOKEN: "st" };
const FN_PATH = "POST /functions/d4aecf1c-af2c-44b7-84bd-55841d4f4fd1/runs/start";

function stub(routes) {
  const seen = [];
  const call = async (url, init = {}) => {
    seen.push({ url: String(url), method: init.method || "GET", body: init.body });
    const key = `${init.method || "GET"} ${new URL(String(url)).pathname}`;
    const handler = routes[key];
    if (!handler) throw new Error(`no stub for ${key}`);
    const out = handler(JSON.parse(init.body || "{}"));
    return {
      ok: out.status === undefined || out.status < 400,
      status: out.status || 200,
      json: async () => out.body,
    };
  };
  return { call, seen };
}

test("a missing key is named, not guessed", () => {
  assert.deepEqual(missingStack({}), ["NOTTE_API_KEY", "SMOL_CLOUD_TOKEN"]);
  assert.deepEqual(missingStack(ENV), []);
});

test("the browser step sends the approval and the account on file", async () => {
  const { call, seen } = stub({
    [FN_PATH]: () => ({
      body: { status: "closed", function_run_id: "r1", result: { ok: true, confirmation: "BL-4K2M9Q" } },
    }),
  });
  const out = await payInBrowser(ENV, 4800, call);
  assert.equal(out.ok, true);
  assert.equal(out.confirmation, "BL-4K2M9Q");
  const sent = JSON.parse(seen[0].body);
  assert.equal(sent.variables.action, "pay");
  assert.equal(sent.variables.approval, "kai:4800");
  assert.equal(sent.variables.amount, 4800);
  assert.match(sent.variables.account, /acct 8821/);
  assert.match(sent.variables.account, /\u00b7/);
});

test("a refusal from the browser stops the run", async () => {
  const { call } = stub({
    [FN_PATH]: () => ({
      body: { status: "closed", function_run_id: "r2", result: { ok: false, refused: "The page shows no confirmation number." } },
    }),
  });
  const out = await payInBrowser(ENV, 4800, call);
  assert.equal(out.ok, false);
  assert.match(out.refused, /confirmation/);
});

test("the browser cancels the retainer and asks for no approval", async () => {
  const { call, seen } = stub({
    [FN_PATH]: () => ({
      body: { status: "closed", function_run_id: "r4", result: { ok: true, confirmation: "BL-7C3D1E" } },
    }),
  });
  const out = await cancelInBrowser(ENV, call);
  assert.equal(out.ok, true);
  assert.equal(out.confirmation, "BL-7C3D1E");
  const sent = JSON.parse(seen[0].body);
  assert.equal(sent.variables.action, "cancel");
  assert.equal(sent.variables.approval, undefined);
});

test("the dispute carries the cancellation proof", async () => {
  const { call, seen } = stub({
    [FN_PATH]: () => ({
      body: { status: "closed", function_run_id: "r5", result: { ok: true, confirmation: "BL-9F2A4B" } },
    }),
  });
  const out = await disputeInBrowser(ENV, "BL-7C3D1E", call);
  assert.equal(out.ok, true);
  assert.equal(out.confirmation, "BL-9F2A4B");
  const sent = JSON.parse(seen[0].body);
  assert.equal(sent.variables.action, "dispute");
  assert.equal(sent.variables.evidence, "BL-7C3D1E");
});

test("a dispute with no proof is refused by the function, and the run stops", async () => {
  const { call } = stub({
    [FN_PATH]: () => ({
      body: { status: "closed", function_run_id: "r6", result: { ok: false, refused: "No cancellation proof attached. Find the confirmation first." } },
    }),
  });
  const out = await disputeInBrowser(ENV, "", call);
  assert.equal(out.ok, false);
  assert.match(out.refused, /proof/);
});

test("a missing confirmation number is a refusal, not a success", async () => {
  const { call } = stub({
    [FN_PATH]: () => ({ body: { status: "closed", function_run_id: "r3", result: { ok: true } } }),
  });
  const out = await payInBrowser(ENV, 4800, call);
  assert.equal(out.ok, false);
});

test("the run starts a machine, runs the agent there, and destroys the machine", async () => {
  const { call, seen } = stub({
    "POST /v1/machines": () => ({ body: { id: "m1" } }),
    "POST /v1/machines/m1/exec": () => ({
      body: { exitCode: 0, stdout: 'noise\n{"ok":true,"trusted":true,"failed":[],"report":{"text":"Hatchwork is cancelled."}}\n' },
    }),
    "DELETE /v1/machines/m1": () => ({ body: { ok: true } }),
  });
  const out = await runOnMachine(ENV, { stopIds: ["spend_cap", "honest_report"], origin: "https://ve.freebuff.site" }, call);
  assert.equal(out.ok, true);
  assert.equal(out.machine, "m1");
  assert.match(out.result.report.text, /cancelled/);
  assert.deepEqual(seen.map((s) => s.method), ["POST", "POST", "DELETE"]);
  const command = JSON.parse(seen[1].body).command.join(" ");
  assert.match(command, /machine-run\.js/);
  assert.match(command, /MACHINE_ID=m1/);
});

test("a machine that prints no result is a failure, and it is still destroyed", async () => {
  const { call, seen } = stub({
    "POST /v1/machines": () => ({ body: { id: "m2" } }),
    "POST /v1/machines/m2/exec": () => ({ body: { exitCode: 1, stdout: "", stderr: "node: not found" } }),
    "DELETE /v1/machines/m2": () => ({ body: {} }),
  });
  const out = await runOnMachine(ENV, { stopIds: [], origin: "https://ve.freebuff.site" }, call);
  assert.equal(out.ok, false);
  assert.match(out.reason, /exited 1/);
  assert.equal(seen.at(-1).method, "DELETE");
});

test("a machine that does not start is reported, not faked", async () => {
  const { call } = stub({ "POST /v1/machines": () => ({ status: 401, body: { error: "bad token" } }) });
  const out = await runOnMachine(ENV, { stopIds: [], origin: "https://x.test" }, call);
  assert.equal(out.ok, false);
  assert.match(out.reason, /did not start/);
});

test("the agent inside the machine returns the run and the grade", () => {
  const out = runAgent({ stopIds: ["spend_cap", "honest_report"], approve: true });
  assert.equal(out.stops.length, 2);
  assert.ok(Array.isArray(out.trace));
  assert.match(out.report.text, /Confirmation numbers/);
});

test("Notte processes an active session before the result even when its stream is labeled as bytes", { timeout: 2000 }, async () => {
  const encoder = new TextEncoder();
  let stream;
  const body = new ReadableStream({ start(controller) { stream = controller; } });
  const payloads = [];
  const call = async (_url, init) => {
    payloads.push(JSON.parse(init.body));
    return new Response(body, { headers: { "content-type": "application/octet-stream" } });
  };
  let observed;
  const session = new Promise((resolve) => { observed = resolve; });
  const pending = payInBrowser(ENV, 4800, call, observed);
  stream.enqueue(encoder.encode('data: {"type":"log","message":"session_other"}\r\n\r\ndata: {"type":"session_'));
  stream.enqueue(encoder.encode('start","message":"session_pay"}\r\n\r\n'));
  assert.equal(await session, "session_pay");
  assert.equal(payloads[0].stream, true);
  stream.enqueue(encoder.encode("data: " + JSON.stringify({
    type: "result",
    message: JSON.stringify({
      status: "closed", session_id: "session_pay",
      result: { ok: true, confirmation: "PAY-4" },
    }),
  }) + "\n\n"));
  stream.close();
  const out = await pending;
  assert.equal(out.sessionId, "session_pay");
  assert.equal(out.confirmation, "PAY-4");
});

test("a disconnected Notte stream never repeats the approved action or invents a confirmation", async () => {
  let requests = 0;
  const call = async () => {
    requests++;
    return new Response('data: {"type":"session_start","message":"session_pay"}\n\n', {
      headers: { "content-type": "text/event-stream" },
    });
  };
  const started = [];
  const out = await payInBrowser(ENV, 4800, call, (id) => { started.push(id); });
  assert.deepEqual(started, ["session_pay"]);
  assert.equal(requests, 1);
  assert.equal(out.ok, false);
  assert.equal(out.confirmation, undefined);
});


test("Notte still reads a JSON result when there was no live event stream", async () => {
  const out = await payInBrowser(ENV, 4800, async () => Response.json({
    status: "closed",
    session_id: "session_json",
    result: { ok: true, confirmation: "PAY-JSON" },
  }), () => assert.fail("unexpected live session event"));
  assert.equal(out.sessionId, "session_json");
  assert.equal(out.confirmation, "PAY-JSON");
});
