import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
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
  globalThis.__GITHUB_CLIENT_ID__ = "test-client-id";
  ({ default: worker } = await import("../worker/index.mjs"));
} finally {
  hooks.deregister();
  delete globalThis.__GITHUB_CLIENT_ID__;
}

const origin = "https://vendor-exit.example";
const created = "2026-12-01T00:00:00.000Z";
const expires = "2099-12-31T00:00:00.000Z";

function fixture(t) {
  const sqlite = new DatabaseSync(":memory:");
  t.after(() => sqlite.close());
  sqlite.exec(`
    CREATE TABLE agents (sub TEXT PRIMARY KEY, number INTEGER NOT NULL, created_at TEXT NOT NULL, stops TEXT NOT NULL);
    CREATE TABLE sessions (token TEXT PRIMARY KEY, sub TEXT NOT NULL, login TEXT, name TEXT, created_at TEXT NOT NULL, expires_at TEXT NOT NULL);
  `);
  const insert = sqlite.prepare("INSERT INTO sessions VALUES (?, ?, ?, ?, ?, ?)");
  insert.run("gh-session", "github:101", "octocat", "The Octocat", created, expires);
  insert.run("non-gh-admin", "google:101", "yfandev", "Owner", created, expires);

  const env = {
    APP_ORIGIN: origin,
    ASSETS: { fetch: () => new Response("Not found", { status: 404 }) },
    DB: {
      batch(statements) { return statements.map((statement) => statement.run()); },
      prepare(sql) {
        const query = sqlite.prepare(sql);
        const bound = (...args) => ({
          run: () => query.run(...args),
          first: () => query.get(...args),
          all: () => ({ results: query.all(...args) }),
        });
        return { ...bound(), bind: bound };
      },
    },
  };

  return {
    sqlite,
    call: (path, init = {}) => worker.fetch(new Request(origin + path, init), env),
  };
}

test("auth/session advertises only GitHub as a sign-in provider", async (t) => {
  const { call } = fixture(t);

  const anonRes = await call("/auth/session");
  assert.equal(anonRes.status, 200);
  const anon = await anonRes.json();
  assert.deepEqual(anon, { user: null, providers: { github: true } });
  assert.equal("google" in anon.providers, false);

  const signedRes = await call("/auth/session", { headers: { cookie: "ve_session=gh-session" } });
  assert.equal(signedRes.status, 200);
  const signed = await signedRes.json();
  assert.deepEqual(signed, {
    user: { sub: "github:101", login: "octocat", name: "The Octocat" },
    providers: { github: true },
  });
});

test("auth/github starts GitHub OAuth with account picker, no scope, and returnTo cookie", async (t) => {
  const { call } = fixture(t);
  const res = await call("/auth/github?returnTo=/agent");
  assert.equal(res.status, 303);

  const to = new URL(String(res.headers.get("location")));
  assert.equal(to.origin, "https://github.com");
  assert.equal(to.pathname, "/login/oauth/authorize");
  assert.equal(to.searchParams.get("client_id"), "test-client-id");
  assert.equal(to.searchParams.get("redirect_uri"), `${origin}/auth/github/callback`);
  assert.equal(to.searchParams.get("prompt"), "select_account");
  assert.equal(to.searchParams.get("scope"), null);
  assert.ok(to.searchParams.get("state"));

  const cookies = res.headers.getSetCookie();
  assert.ok(cookies.some((c) => c.startsWith("ve_state=") && c.includes("HttpOnly")));
  assert.ok(cookies.some((c) => c.startsWith("ve_return=%2Fagent;")));
});

test("Google auth routes are disabled and fall through as 404", async (t) => {
  const { call } = fixture(t);
  assert.equal((await call("/auth/google?returnTo=/agent")).status, 404);
  assert.equal((await call("/auth/google/callback?code=x&state=y")).status, 404);
});

test("POST /auth/signout clears the session and redirects to the home page", async (t) => {
  const { call, sqlite } = fixture(t);
  const res = await call("/auth/signout", {
    method: "POST",
    headers: { cookie: "ve_session=gh-session" },
  });
  assert.equal(res.status, 303);
  assert.equal(res.headers.get("location"), `${origin}/`);
  const cookies = res.headers.getSetCookie();
  assert.ok(cookies.some((c) => c.startsWith("ve_session=;") && c.includes("Max-Age=0")));
  assert.equal(sqlite.prepare("SELECT * FROM sessions WHERE token = ?").get("gh-session"), undefined);
});

test("/admin redirects unauthenticated users to GitHub and rejects non-github subjects", async (t) => {
  const { call } = fixture(t);
  const anon = await call("/admin");
  assert.equal(anon.status, 303);
  assert.equal(anon.headers.get("location"), `${origin}/auth/github?returnTo=/admin`);

  const nonGh = await call("/admin", { headers: { cookie: "ve_session=non-gh-admin" } });
  assert.equal(nonGh.status, 403);
});

test("home page links signed-out visitors directly to /auth/github and AgentPage stays GitHub-only", async () => {
  const [stage, topbar, agentPage] = await Promise.all([
    readFile(new URL("../frontend/src/views/live/CommandStage.tsx", import.meta.url), "utf8"),
    readFile(new URL("../frontend/src/shell/TopBar.tsx", import.meta.url), "utf8"),
    readFile(new URL("../frontend/src/agent/AgentPage.tsx", import.meta.url), "utf8"),
  ]);

  assert.match(stage, /signedIn \? "\/agent" : "\/auth\/github\?returnTo=\/agent"/);
  assert.match(stage, /Sign in with GitHub/);
  assert.match(topbar, /signedIn \? "\/agent" : "\/auth\/github\?returnTo=\/agent"/);
  assert.doesNotMatch(agentPage, /\/auth\/google/);
  assert.match(agentPage, /\/auth\/github\?returnTo=\/agent/);
});
