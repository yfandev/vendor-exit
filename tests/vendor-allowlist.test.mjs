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
  globalThis.__GOOGLE_CLIENT_ID__ = "";
  ({ default: worker } = await import("../worker/index.mjs"));
} finally {
  hooks.deregister();
  delete globalThis.__GITHUB_CLIENT_ID__;
  delete globalThis.__GOOGLE_CLIENT_ID__;
}

const origin = "https://vendor-exit.example";
const vendor = "/api/vendors/cursor";
const created = "2025-12-01T00:00:00.000Z";
const expires = "2099-12-31T00:00:00.000Z";

function fixture(t) {
  const sqlite = new DatabaseSync(":memory:");
  t.after(() => sqlite.close());
  sqlite.exec(`
    CREATE TABLE agents (sub TEXT PRIMARY KEY, number INTEGER NOT NULL, created_at TEXT NOT NULL, stops TEXT NOT NULL);
    CREATE TABLE sessions (token TEXT PRIMARY KEY, sub TEXT NOT NULL, login TEXT, name TEXT, created_at TEXT NOT NULL, expires_at TEXT NOT NULL);
  `);
  sqlite.prepare("INSERT INTO agents VALUES (?, ?, ?, ?)").run("github:101", 35, created, "[]");
  const insert = sqlite.prepare("INSERT INTO sessions VALUES (?, ?, ?, NULL, ?, ?)");
  insert.run("owner", "github:101", "owner", created, expires);
  insert.run("renamed", "github:101", "renamed", created, expires);
  insert.run("other", "google:101", "owner", created, expires);
  insert.run("expired", "github:101", "owner", created, created);

  const env = { APP_ORIGIN: origin, DB: {
    batch(statements) { return statements.map(statement => statement.run()); },
    prepare(sql) {
      const query = sqlite.prepare(sql);
      const bound = (...args) => ({
        run: () => query.run(...args),
        first: () => query.get(...args),
        all: () => ({ results: query.all(...args) }),
      });
      return { ...bound(), bind: bound };
    },
  } };
  return (path, token, body, requestOrigin = origin) => worker.fetch(new Request(origin + path,
    body === undefined
      ? { headers: token ? { cookie: `ve_session=${token}` } : {} }
      : {
        method: "POST",
        headers: { origin: requestOrigin, "content-type": "application/json", ...(token ? { cookie: `ve_session=${token}` } : {}) },
        body: JSON.stringify(body),
      }), env);
}

test("Cursor permission migrates default-denied and persists per stable provider account", async (t) => {
  const call = fixture(t);
  async function read(path, token, body) {
    const response = await call(path, token, body);
    assert.equal(response.status, 200);
    assert.equal(response.headers.get("cache-control"), "private, no-store");
    return response.json();
  }

  const legacy = await read("/api/agent", "owner");
  assert.equal(legacy.agent.number, 35);
  assert.equal(legacy.agent.createdAt, created);
  assert.deepEqual(legacy.vendors, { cursor: false });

  assert.deepEqual(await read(vendor, "other"), { enabled: false, owner: "google:101" });
  assert.deepEqual(await read(vendor, "owner", { enabled: true }), { enabled: true, owner: "github:101" });
  assert.deepEqual(await read(vendor, "owner", { enabled: true }), { enabled: true, owner: "github:101" });
  assert.deepEqual(await read(vendor, "renamed"), { enabled: true, owner: "github:101" });
  assert.deepEqual((await read("/api/agent", "renamed")).vendors, { cursor: true });
  assert.deepEqual((await read("/api/agent", "other")).vendors, { cursor: false });

  assert.deepEqual(await read(vendor, "renamed", { enabled: false }), { enabled: false, owner: "github:101" });
  assert.deepEqual(await read(vendor, "owner"), { enabled: false, owner: "github:101" });
  assert.deepEqual((await read("/api/agent", "owner")).vendors, { cursor: false });
});

test("Cursor permission requires a current session, same-origin write and exact boolean body", async (t) => {
  const call = fixture(t);
  assert.equal((await call(vendor)).status, 401);
  assert.equal((await call(vendor, "expired")).status, 401);
  assert.equal((await call(vendor, undefined, { enabled: true })).status, 401);
  assert.equal((await call(vendor, "owner", { enabled: true }, "https://different.example")).status, 403);

  for (const body of [null, [], {}, { enabled: "true" }, { enabled: true, owner: "google:101" }]) {
    assert.equal((await call(vendor, "owner", body)).status, 400);
  }
  assert.deepEqual(await (await call(vendor, "owner")).json(), { enabled: false, owner: "github:101" });
});
