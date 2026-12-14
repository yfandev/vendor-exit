import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import { DatabaseSync } from "node:sqlite";
import test from "node:test";

const adminPage = new URL("../admin/demo.html", import.meta.url).href;
const hooks = registerHooks({
  load(url, context, nextLoad) {
    if (url === adminPage) return { format: "module", source: 'export default "";', shortCircuit: true };
    return nextLoad(url, context);
  },
});
let worker;
try {
  globalThis.__GITHUB_CLIENT_ID__ = "";
  ({ default: worker } = await import("../worker/index.mjs"));
} finally {
  hooks.deregister();
  delete globalThis.__GITHUB_CLIENT_ID__;
}

const origin = "https://vendor-exit.example";
const path = "/api/runs/cleanup";
const old = "2024-01-01T00:00:00.000Z";
const before = "2024-02-01T00:00:00.001Z";
const recent = "2024-03-01T00:00:00.000Z";

async function fixture(t) {
  const sqlite = new DatabaseSync(":memory:");
  t.after(() => sqlite.close());
  const DB = {
    batch(statements) {
      sqlite.exec("BEGIN");
      try {
        const results = statements.map((stmt) => stmt.batch());
        sqlite.exec("COMMIT");
        return results;
      } catch (error) {
        sqlite.exec("ROLLBACK");
        throw error;
      }
    },
    prepare(sql) {
      const query = sqlite.prepare(sql);
      const bind = (...args) => {
        const run = () => ({ meta: query.run(...args) });
        const all = () => ({ results: query.all(...args) });
        return { run, all, first: () => query.get(...args), batch: sql.startsWith("SELECT") ? all : run };
      };
      return { ...bind(), bind };
    },
  };
  const call = (route, options) => worker.fetch(new Request(origin + route, options), { APP_ORIGIN: origin, DB });
  await call("/auth/session");
  const session = sqlite.prepare("INSERT INTO sessions VALUES (?, ?, ?, NULL, ?, ?)");
  session.run("owner", "github:1", "owner", old, "2099-01-01T00:00:00.000Z");
  session.run("other", "github:2", "other", old, "2099-01-01T00:00:00.000Z");
  session.run("expired", "github:1", "owner", old, recent);
  const run = sqlite.prepare("INSERT INTO runs VALUES (?, ?, ?, 'Hatchwork', ?, '[]', '[]', 4800, ?, ?)");
  return {
    call,
    add(id, status, { sub = "github:1", createdAt = old, decidedAt = null } = {}) {
      run.run(id, sub, id, status, createdAt, decidedAt);
    },
    remaining() {
      return sqlite.prepare("SELECT id FROM runs ORDER BY id").all().map((row) => row.id);
    },
    clean(body, { token = "owner", from = origin } = {}) {
      return call(path, {
        method: "POST",
        headers: { origin: from, "content-type": "application/json", cookie: `ve_session=${token}` },
        body: JSON.stringify(body),
      });
    },
  };
}

test("run cleanup removes all older finished runs, preserving active and other owners' runs", async (t) => {
  const { add, call, clean, remaining } = await fixture(t);
  for (let i = 0; i < 22; i += 1) add(`old-done-${i}`, "done", { decidedAt: old });
  add("old-declined", "declined", { decidedAt: "2024-02-01T00:00:00Z" });
  add("legacy", "stopped");
  add("awaiting", "waiting");
  add("running", "running");
  add("unknown", "unknown");
  add("boundary", "done", { decidedAt: before });
  add("new", "done", { createdAt: recent });
  add("finished-recently", "done", { decidedAt: recent });
  add("other-owner", "done", { sub: "github:2", decidedAt: old });

  const result = await clean({ before });
  assert.equal(result.status, 200);
  assert.equal(result.headers.get("cache-control"), "private, no-store");
  const { deleted, runs } = await result.json();
  assert.equal(deleted, 24);
  assert.deepEqual(remaining(), ["awaiting", "boundary", "finished-recently", "new", "other-owner", "running", "unknown"]);
  assert.equal(runs[0].id, "new");
  assert.deepEqual(runs, (await (await call("/api/agent", { headers: { cookie: "ve_session=owner" } })).json()).runs);
  assert.deepEqual(await (await clean({ before })).json(), { deleted: 0, runs });
});

test("run cleanup requires an authenticated same-origin POST and an exact past cutoff", async (t) => {
  const { add, call, clean, remaining } = await fixture(t);
  add("old", "done");
  assert.equal((await clean({ before }, { token: "" })).status, 401);
  assert.equal((await clean({ before }, { token: "expired" })).status, 401);
  assert.equal((await clean({ before }, { from: "https://elsewhere.example" })).status, 403);
  assert.equal((await call(path, { headers: { cookie: "ve_session=owner" } })).status, 405);
  for (const body of [
    null, [], {}, { before: null }, { before: "2024-02-30T00:00:00.000Z" },
    { before: old.slice(0, 10) }, { before: "2999-01-01T00:00:00.000Z" },
    { before, owner: "github:2" }, { before: "' OR 1=1 --" },
  ]) assert.equal((await clean(body)).status, 400, JSON.stringify(body));
  assert.deepEqual(remaining(), ["old"]);
});
