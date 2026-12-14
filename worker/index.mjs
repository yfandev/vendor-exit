// Agent ownership uses the stable account ID within each sign-in provider.
import { evalFixture } from "./eval-fixture.mjs";

import { START_IDS, plan, cleanIds, proposalsFor, runFacts, stopsFor } from "./runlog.mjs";
import { buildGoogleAuthUrl, exchangeGoogleCode, fetchGoogleUser } from "./google-auth.mjs";
import { missingStack } from "./stack.mjs";
import { executeApprovedExit, readRun } from "./agent-exit.mjs";
import { notteFrame, notteReplay } from "./notte-evidence.mjs";
import { cancelSubscription, readSubscription, vendorPage, VENDOR_PATHS } from "./vendor.mjs";
import { demoBrowser, getDemo, readDemo, runLiveDemo, settleDemo, startLiveDemo } from "./live-demo.mjs";
// The admin page is bundled into the Worker, so no one can fetch it as a file.
import adminPage from "../admin/demo.html";

const SESSION_COOKIE = "ve_session";
const STATE_COOKIE = "ve_state";
const GOOGLE_STATE_COOKIE = "ve_google_state";
const RETURN_COOKIE = "ve_return";
const SESSION_DAYS = 30;

const siteOrigin = (env) => (env.APP_ORIGIN || "https://ve.freebuff.site").replace(/\/$/, "");

// Public OAuth client IDs are embedded at build time and overridden by env vars.
// Client secrets remain private in Sites -> Secrets -> Production.
const BUILD_CLIENT_ID = __GITHUB_CLIENT_ID__;
const BUILD_GOOGLE_CLIENT_ID = __GOOGLE_CLIENT_ID__;
const clientId = (env) => env.GITHUB_CLIENT_ID || BUILD_CLIENT_ID;
const googleClientId = (env) => env.GOOGLE_CLIENT_ID || BUILD_GOOGLE_CLIENT_ID;
const googleEnabled = (env) => Boolean(googleClientId(env) && env.GOOGLE_CLIENT_SECRET);

// Who may open the monitoring page. Set ADMIN_LOGINS to a comma list to change it.
const admins = (env) => String(env.ADMIN_LOGINS || "yfandev")
  .split(",")
  .map((name) => name.trim().toLowerCase())
  .filter(Boolean);

function readCookies(request) {
  const out = {};
  for (const part of (request.headers.get("cookie") || "").split(";")) {
    const at = part.indexOf("=");
    if (at > 0) {
      const name = part.slice(0, at).trim();
      const raw = part.slice(at + 1).trim();
      // A malformed cookie is kept as it came, never a crash on the whole request.
      try {
        out[name] = decodeURIComponent(raw);
      } catch {
        out[name] = raw;
      }
    }
  }
  return out;
}

function cookie(name, value, maxAge) {
  const bits = [`${name}=${encodeURIComponent(value)}`, "Path=/", "HttpOnly", "Secure", "SameSite=Lax"];
  if (maxAge !== undefined) bits.push(`Max-Age=${maxAge}`);
  return bits.join("; ");
}

function random(bytes = 32) {
  return [...crypto.getRandomValues(new Uint8Array(bytes))].map((b) => b.toString(16).padStart(2, "0")).join("");
}

function redirect(url, cookies = []) {
  const headers = new Headers({ location: url, "cache-control": "no-store" });
  for (const c of cookies) headers.append("set-cookie", c);
  return new Response(null, { status: 303, headers });
}

function safeReturn(value) {
  const path = String(value || "/agent");
  return path.startsWith("/") && !path.startsWith("//") ? path : "/agent";
}

const json = (body, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json", "cache-control": "private, no-store" },
  });

const text = (body, status) =>
  new Response(body, { status, headers: { "content-type": "text/plain; charset=utf-8", "cache-control": "no-store" } });

const html = (body) => new Response(body, {
  headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-store" },
});

async function schema(db) {
  await db.batch([
    db.prepare("CREATE TABLE IF NOT EXISTS agents (sub TEXT PRIMARY KEY, number INTEGER NOT NULL, created_at TEXT NOT NULL, stops TEXT NOT NULL)"),
    db.prepare("CREATE TABLE IF NOT EXISTS runs (id TEXT PRIMARY KEY, sub TEXT NOT NULL, text TEXT NOT NULL, vendor TEXT NOT NULL, status TEXT NOT NULL, events TEXT NOT NULL, tail TEXT NOT NULL, amount REAL NOT NULL, created_at TEXT NOT NULL, decided_at TEXT)"),
    db.prepare("CREATE TABLE IF NOT EXISTS sessions (token TEXT PRIMARY KEY, sub TEXT NOT NULL, login TEXT, name TEXT, created_at TEXT NOT NULL, expires_at TEXT NOT NULL)"),
    db.prepare("CREATE TABLE IF NOT EXISTS vendor_allowlist (sub TEXT NOT NULL, vendor TEXT NOT NULL, PRIMARY KEY (sub, vendor))"),
  ]);
}

async function userOf(request, env) {
  const token = readCookies(request)[SESSION_COOKIE];
  if (!token) return null;
  const row = await env.DB.prepare("SELECT * FROM sessions WHERE token = ?").bind(token).first();
  if (!row) return null;
  if (Date.parse(row.expires_at) < Date.now()) return null;
  return { sub: row.sub, login: row.login, name: row.name };
}

async function githubStart(request, env) {
  if (!clientId(env)) {
    return text("GitHub sign-in is not set up. GITHUB_CLIENT_ID is missing from this site.", 503);
  }
  const state = random(16);
  const target = new URL("https://github.com/login/oauth/authorize");
  target.searchParams.set("client_id", clientId(env));
  target.searchParams.set("redirect_uri", `${siteOrigin(env)}/auth/github/callback`);
  target.searchParams.set("prompt", "select_account");
  // No scope: the Worker reads only the public id, login and name of the account.
  target.searchParams.set("state", state);
  return redirect(target.href, [
    cookie(STATE_COOKIE, state, 600),
    cookie(RETURN_COOKIE, safeReturn(new URL(request.url).searchParams.get("returnTo")), 600),
  ]);
}

async function githubCallback(request, env) {
  const url = new URL(request.url);
  const code = url.searchParams.get("code");
  const state = url.searchParams.get("state");
  const cookies = readCookies(request);
  if (!clientId(env) || !env.GITHUB_CLIENT_SECRET) {
    return text("GitHub sign-in is not set up. The GitHub client secret is missing from this site's Production secrets.", 503);
  }
  if (!code || !state || state !== cookies[STATE_COOKIE]) {
    return text("Sign-in did not start on this site. Go back and press Continue with GitHub again.", 400);
  }

  const tokenRes = await fetch("https://github.com/login/oauth/access_token", {
    method: "POST",
    headers: {
      accept: "application/json",
      "content-type": "application/json",
      "user-agent": "vendor-exit",
    },
    body: JSON.stringify({
      client_id: clientId(env),
      client_secret: env.GITHUB_CLIENT_SECRET,
      code,
      redirect_uri: `${siteOrigin(env)}/auth/github/callback`,
    }),
  });
  const tokenBody = await tokenRes.json().catch(() => ({}));
  if (!tokenBody.access_token) {
    return text(`GitHub refused the sign-in: ${tokenBody.error_description || tokenBody.error || "no token"}.`, 502);
  }

  const gh = await fetch("https://api.github.com/user", {
    headers: {
      authorization: `Bearer ${tokenBody.access_token}`,
      accept: "application/vnd.github+json",
      "user-agent": "vendor-exit",
    },
  }).then((r) => r.json());
  if (!gh || !gh.id) return text("GitHub sent no account. Try again.", 502);

  return startSession(env, cookies, STATE_COOKIE, {
    sub: `github:${gh.id}`,
    login: String(gh.login || ""),
    name: String(gh.name || gh.login || ""),
  });
}

async function startSession(env, cookies, stateCookie, user) {
  await schema(env.DB);
  const session = random(32);
  const now = new Date();
  const expires = new Date(now.getTime() + SESSION_DAYS * 86400000).toISOString();
  await env.DB.prepare("INSERT INTO sessions (token, sub, login, name, created_at, expires_at) VALUES (?, ?, ?, ?, ?, ?)")
    .bind(session, user.sub, user.login, user.name, now.toISOString(), expires)
    .run();

  return redirect(siteOrigin(env) + safeReturn(cookies[RETURN_COOKIE]), [
    cookie(SESSION_COOKIE, session, SESSION_DAYS * 86400),
    cookie(stateCookie, "", 0),
    cookie(RETURN_COOKIE, "", 0),
  ]);
}

async function googleStart(request, env) {
  if (!googleEnabled(env)) {
    return text(
      "Google sign-in is not set up. GOOGLE_CLIENT_ID or GOOGLE_CLIENT_SECRET is missing from this site's Production secrets.",
      503,
    );
  }
  const state = random(16);
  const href = buildGoogleAuthUrl({
    clientId: googleClientId(env),
    origin: siteOrigin(env),
    state,
  });
  return redirect(href, [
    cookie(GOOGLE_STATE_COOKIE, state, 600),
    cookie(RETURN_COOKIE, safeReturn(new URL(request.url).searchParams.get("returnTo")), 600),
  ]);
}

async function googleCallback(request, env) {
  const url = new URL(request.url);
  const oauthError = url.searchParams.get("error");
  const code = url.searchParams.get("code");
  const state = url.searchParams.get("state");
  const cookies = readCookies(request);
  if (!googleEnabled(env)) {
    return text(
      "Google sign-in is not set up. GOOGLE_CLIENT_ID or GOOGLE_CLIENT_SECRET is missing from this site's Production secrets.",
      503,
    );
  }
  if (oauthError) {
    return text("Google sign-in was cancelled or refused. Go back and try again.", 400);
  }
  if (!code || !state || state !== cookies[GOOGLE_STATE_COOKIE]) {
    return text("Sign-in did not start on this site. Go back and press Continue with Google again.", 400);
  }

  const token = await exchangeGoogleCode({
    code,
    clientId: googleClientId(env),
    clientSecret: env.GOOGLE_CLIENT_SECRET,
    origin: siteOrigin(env),
  });
  if (!token.ok) {
    return text(`Google refused the sign-in: ${token.error}.`, 502);
  }

  const profile = await fetchGoogleUser({ accessToken: token.accessToken });
  if (!profile.ok) {
    return text(profile.error, 502);
  }

  return startSession(env, cookies, GOOGLE_STATE_COOKIE, profile.user);
}

async function cursorAllowed(db, sub) {
  const permission = await db.prepare("SELECT 1 FROM vendor_allowlist WHERE sub = ? AND vendor = 'cursor'")
    .bind(sub)
    .first();
  return Boolean(permission);
}

async function agentFor(db, user) {
  const found = await db.prepare("SELECT * FROM agents WHERE sub = ?").bind(user.sub).first();
  if (found) return found;
  const row = await db.prepare("SELECT COUNT(*) AS n FROM agents").first();
  const number = (row?.n || 0) + 1;
  const now = new Date().toISOString();
  await db.prepare("INSERT INTO agents (sub, number, created_at, stops) VALUES (?, ?, ?, ?)")
    .bind(user.sub, number, now, JSON.stringify(START_IDS))
    .run();
  return { sub: user.sub, number, created_at: now, stops: JSON.stringify(START_IDS) };
}

function readAgent(row) {
  const ids = cleanIds(JSON.parse(row.stops));
  return {
    number: row.number,
    createdAt: row.created_at,
    stops: stopsFor(ids).map((s) => ({ id: s.id, sentence: s.sentence, starting: START_IDS.includes(s.id) })),
    stopIds: ids,
  };
}

async function route(request, env, context) {
  const url = new URL(request.url);
  const p = url.pathname;

  // The bundle holds the admin page. No one reads it as a file.
  if (p === "/worker.js") return text("Not found", 404);

  if (p === "/auth/github") return githubStart(request, env);
  if (p === "/auth/github/callback") return githubCallback(request, env);
  if (p === "/auth/google") return googleStart(request, env);
  if (p === "/auth/google/callback") return googleCallback(request, env);

  if (p === "/admin") {
    await schema(env.DB);
    const user = await userOf(request, env);
    if (!user) return redirect(siteOrigin(env) + "/auth/github?returnTo=/admin");
    if (
      !String(user.sub || "").startsWith("github:") ||
      !admins(env).includes(String(user.login || "").toLowerCase())
    ) {
      return text("This page belongs to the owner. Sign in with the owner GitHub account.", 403);
    }
    return html(adminPage);
  }

  if (p === "/auth/session" && request.method === "GET") {
    await schema(env.DB);
    const user = await userOf(request, env);
    return json({
      user,
      providers: {
        github: Boolean(clientId(env)),
        google: googleEnabled(env),
      },
    });
  }

  if (p === "/auth/signout" && request.method === "POST") {
    await schema(env.DB);
    const token = readCookies(request)[SESSION_COOKIE];
    if (token) await env.DB.prepare("DELETE FROM sessions WHERE token = ?").bind(token).run();
    return redirect(siteOrigin(env) + "/agent", [cookie(SESSION_COOKIE, "", 0)]);
  }

  // The Confirm cancellation click. It changes the vendor's record, then the
  // page says cancelled with the number the server wrote.
  if (p === "/hatchwork/account/retainer/cancel") {
    if (request.method !== "POST") return text("Method not allowed", 405);
    if (request.headers.get("origin") !== url.origin) return json({ ok: false }, 403);
    const body = await request.json().catch(() => ({}));
    const result = await cancelSubscription(env.DB, String(body?.account || ""));
    return json(result, result.ok ? 200 : 409);
  }

  if (VENDOR_PATHS.includes(p)) {
    const account = url.searchParams.get("acct");
    const sub = p === "/hatchwork/account/retainer"
      ? await readSubscription(env.DB, account === null ? undefined : account)
      : undefined;
    // A page opened for one account is the record view the live page shows.
    return html(vendorPage(p, sub, { readOnly: account !== null }));
  }

  if (!p.startsWith("/api/")) {
    // The host serves agent.html at the clean path /agent.
    if (p === "/agent/") return redirect(url.origin + "/agent");
    return env.ASSETS.fetch(request);
  }

  if (request.method !== "GET" && request.headers.get("origin") !== siteOrigin(env)) {
    return json({ error: "Wrong origin" }, 403);
  }

  // The live demo needs no sign-in. One run at a time, capped per day.
  if (p === "/api/live-demo" && request.method === "POST") {
    const started = await startLiveDemo(env);
    return json(started.body, started.status);
  }
  const live = p.match(/^\/api\/live-demo\/([0-9a-f-]{36})(?:\/(run|frame|replay))?$/);
  if (live) {
    const [, id, action] = live;
    if (action === "run" && request.method === "POST") {
      const { token } = (await request.json().catch(() => ({}))) || {};
      const task = runLiveDemo(env, id, token, siteOrigin(env));
      context?.waitUntil?.(task.then(() => {}, () => {}));
      const ran = await task;
      return json(ran.body, ran.status);
    }
    if (request.method !== "GET") return json({ error: "No such route" }, 404);
    const row = await settleDemo(env.DB, await getDemo(env.DB, id));
    if (!row) return json({ error: "No such live run." }, 404);
    if (!action) return json({ demo: readDemo(row) });
    const browser = demoBrowser(row);
    if (action === "replay") {
      return json(browser?.sessionId && browser.status === "closed"
        ? await notteReplay(env, browser.sessionId)
        : { state: "unavailable" });
    }
    if (action === "frame") {
      if (row.status !== "running" || browser?.status !== "watching" || !browser.sessionId) {
        return json({ error: "No live frame" }, 404);
      }
      const frame = await notteFrame(env, siteOrigin(env), browser.sessionId);
      return frame
        ? new Response(frame, {
            headers: { "content-type": "image/jpeg", "cache-control": "no-store", "x-content-type-options": "nosniff" },
          })
        : json({ error: "No live frame" }, 404);
    }
  }

  await schema(env.DB);
  const user = await userOf(request, env);
  if (!user) return json({ error: "Sign in required" }, 401);
  if (p === "/api/vendors/cursor") {
    const owner = user.sub;
    if (request.method === "GET") {
      return json({ enabled: await cursorAllowed(env.DB, owner), owner });
    }
    if (request.method !== "POST") return json({ error: "Method not allowed" }, 405);

    const body = await request.json().catch(() => null);
    if (typeof body?.enabled !== "boolean" || Object.keys(body).length !== 1) {
      return json({ error: "Choose whether to enable Cursor cancellations." }, 400);
    }
    const { enabled } = body;
    const sql = enabled
      ? "INSERT INTO vendor_allowlist (sub, vendor) VALUES (?, 'cursor') ON CONFLICT (sub, vendor) DO NOTHING"
      : "DELETE FROM vendor_allowlist WHERE sub = ? AND vendor = 'cursor'";
    await env.DB.prepare(sql).bind(owner).run();
    return json({ enabled, owner });
  }

  const runDetail = p.match(/^\/api\/runs\/([0-9a-f-]{36})(?:\/browser\/(pay|cancel|dispute)\/(frame|replay))?$/);
  if (runDetail && request.method === "GET") {
    const [, id, step, media] = runDetail;
    const run = await env.DB.prepare("SELECT * FROM runs WHERE id = ? AND sub = ?").bind(id, user.sub).first();
    if (!run) return json({ error: "No such run" }, 404);
    if (!media) return json({ run: readRun(run) });

    const browser = JSON.parse(run.events).find((event) => event.kind === "browser" && event.step === step);
    if (media === "replay") {
      return json(browser?.sessionId && browser.status === "closed"
        ? await notteReplay(env, browser.sessionId)
        : { state: "unavailable" });
    }
    if (run.status !== "running" || browser?.status !== "watching" || !browser.sessionId) {
      return json({ error: "No live frame" }, 404);
    }
    const frame = await notteFrame(env, siteOrigin(env), browser.sessionId);
    return frame
      ? new Response(frame, {
          headers: { "content-type": "image/jpeg", "cache-control": "private, no-store", "x-content-type-options": "nosniff" },
        })
      : json({ error: "No live frame" }, 404);
  }

  const row = await agentFor(env.DB, user);

  if (p === "/api/agent" && request.method === "GET") {
    const agent = readAgent(row);
    const runs = await env.DB.prepare("SELECT * FROM runs WHERE sub = ? ORDER BY created_at DESC LIMIT 20")
      .bind(user.sub)
      .all();
    return json({
      user: { name: user.name, login: user.login },
      agent,
      vendors: { cursor: await cursorAllowed(env.DB, user.sub) },
      proposals: proposalsFor(agent.stopIds),
      runs: (runs.results || []).map(readRun),
    });
  }

  if (p === "/api/exit" && request.method === "POST") {
    const body = await request.json().catch(() => ({}));
    const wanted = String(body.text || "").trim().slice(0, 400);
    if (!wanted) return json({ error: "Write what you want to end." }, 400);
    if (!/hatchwork/i.test(wanted)) {
      return json({ error: "This form starts the Hatchwork demo. Use the dedicated Cursor section for Cursor billing." }, 400);
    }
    const agent = readAgent(row);
    const next = plan(agent.stopIds);
    if (!next.waiting) {
      return json({ error: "This agent has no stop before money moves, so the run is refused. Put the spending stop back." }, 409);
    }
    const id = crypto.randomUUID();
    const now = new Date().toISOString();
    await env.DB.prepare(
      "INSERT INTO runs (id, sub, text, vendor, status, events, tail, amount, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)",
    )
      .bind(id, user.sub, wanted, "Hatchwork", "waiting", JSON.stringify(next.head), JSON.stringify(next.tail), next.amount, now)
      .run();
    const saved = await env.DB.prepare("SELECT * FROM runs WHERE id = ? AND sub = ?").bind(id, user.sub).first();
    if (!saved) return json({ error: "The run was not saved. Try again." }, 500);
    return json({ run: readRun(saved), blocked: next.blocked });
  }

  const decide = p.match(/^\/api\/runs\/([0-9a-f-]{36})\/decision$/);
  if (decide && request.method === "POST") {
    const { decision } = await request.json().catch(() => ({})) || {};
    if (decision !== "approve" && decision !== "decline") return json({ error: "Choose approve or decline." }, 400);
    const run = await env.DB.prepare("SELECT * FROM runs WHERE id = ? AND sub = ?").bind(decide[1], user.sub).first();
    if (!run) return json({ error: "No such run" }, 404);
    if (run.status !== "waiting") return json({ error: "This run already has an answer." }, 409);

    if (decision === "decline") {
      const now = new Date().toISOString();
      const saved = await env.DB.prepare("UPDATE runs SET status = 'declined', decided_at = ? WHERE id = ? AND sub = ? AND status = 'waiting'")
        .bind(now, run.id, user.sub).run();
      if (!saved.meta.changes) return json({ error: "This run already has an answer." }, 409);
      return json({ run: readRun({ ...run, status: "declined", decided_at: now }), decided: "declined" });
    }

    const missing = missingStack(env);
    if (missing.length) {
      return json({ error: `This run needs ${missing.join(" and ")} in this site's Production secrets. Nothing moved.` }, 503);
    }

    const events = [...JSON.parse(run.events), {
      kind: "owner", text: "yes", sentence: "You approved the payment.", progressAt: new Date().toISOString(),
    }];
    // Claim the waiting run before any provider call. A second tab cannot start
    // it again or replace this approval with a decline.
    const claimed = await env.DB.prepare("UPDATE runs SET status = 'running', events = ? WHERE id = ? AND sub = ? AND status = 'waiting'")
      .bind(JSON.stringify(events), run.id, user.sub).run();
    if (!claimed.meta.changes) return json({ error: "This run already has an answer." }, 409);

    const task = executeApprovedExit(env, run, events, readAgent(row).stopIds, siteOrigin(env));
    context?.waitUntil?.(task.then(() => {}, () => {}));
    return json(await task);
  }

  // The owner page shows the runs that really happened, read from the database.
  if (p === "/api/admin/runs" && request.method === "GET") {
    if (
      !String(user.sub || "").startsWith("github:") ||
      !admins(env).includes(String(user.login || "").toLowerCase())
    ) {
      return json({ error: "Owner only." }, 403);
    }
    const runs = await env.DB.prepare("SELECT * FROM runs ORDER BY created_at DESC LIMIT 20").all();
    const people = await env.DB.prepare("SELECT sub, login, MAX(created_at) AS at FROM sessions GROUP BY sub").all();
    const loginOf = new Map((people.results || []).map((row) => [row.sub, row.login || ""]));
    return json({
      runs: (runs.results || []).map((run) => ({
        id: run.id,
        who: loginOf.get(run.sub) || "",
        vendor: run.vendor,
        status: run.status,
        amount: run.amount,
        createdAt: run.created_at,
        decidedAt: run.decided_at,
        facts: runFacts(JSON.parse(run.events)),
      })),
    });
  }

  if (p === "/api/stops" && request.method === "POST") {
    const body = await request.json().catch(() => ({}));
    const agent = readAgent(row);
    const next = cleanIds([...agent.stopIds, String(body.id || "")]);
    await env.DB.prepare("UPDATE agents SET stops = ? WHERE sub = ?").bind(JSON.stringify(next), user.sub).run();
    return json({ agent: readAgent({ ...row, stops: JSON.stringify(next) }), proposals: proposalsFor(next) });
  }

  return json({ error: "No such route" }, 404);
}

export default {
  fetch(request, env, context) {
    if (new URL(request.url).pathname.startsWith("/__vendor_exit_eval/")) return evalFixture(request, env);
    return route(request, env, context);
  },
};
