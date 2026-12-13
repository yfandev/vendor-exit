// The server for the agent page. One row per person, keyed by the Freebuff sign-in
// subject. Nothing here trusts an id from the client.

import { createFreebuffAuth, isSameOriginRequest } from "@freebuff/auth";
import { START_IDS, plan, outcome, cleanIds, proposalsFor, stopsFor } from "./runlog.mjs";

let auth;
let wrapped;

function setup(env) {
  auth ??= createFreebuffAuth({
    clientId: env.FREEBUFF_CLIENT_ID,
    issuer: env.FREEBUFF_ISSUER,
    baseUrl: env.APP_ORIGIN,
  });
  const signed = auth;
  wrapped ??= signed.wrap(async (request, env) => route(request, env, signed));
  return wrapped;
}

const json = (body, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json", "cache-control": "private, no-store" },
  });

async function schema(db) {
  await db.batch([
    db.prepare("CREATE TABLE IF NOT EXISTS agents (sub TEXT PRIMARY KEY, number INTEGER NOT NULL, created_at TEXT NOT NULL, stops TEXT NOT NULL)"),
    db.prepare("CREATE TABLE IF NOT EXISTS runs (id TEXT PRIMARY KEY, sub TEXT NOT NULL, text TEXT NOT NULL, vendor TEXT NOT NULL, status TEXT NOT NULL, events TEXT NOT NULL, tail TEXT NOT NULL, amount REAL NOT NULL, created_at TEXT NOT NULL, decided_at TEXT)"),
  ]);
}

async function agentFor(db, user, profile) {
  const found = await db.prepare("SELECT * FROM agents WHERE sub = ?").bind(user.sub).first();
  if (found) return found;
  const row = await db.prepare("SELECT COUNT(*) AS n FROM agents").first();
  const number = (row?.n || 0) + 1;
  const now = new Date().toISOString();
  await db
    .prepare("INSERT INTO agents (sub, number, created_at, stops) VALUES (?, ?, ?, ?)")
    .bind(user.sub, number, now, JSON.stringify(START_IDS))
    .run();
  return { sub: user.sub, number, created_at: now, stops: JSON.stringify(START_IDS), name: profile?.name || null };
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

function readRun(row) {
  return {
    id: row.id,
    text: row.text,
    vendor: row.vendor,
    status: row.status,
    amount: row.amount,
    createdAt: row.created_at,
    decidedAt: row.decided_at,
    events: JSON.parse(row.events),
  };
}

async function route(request, env, signed) {
  const url = new URL(request.url);
  const p = url.pathname;

  if (!p.startsWith("/api/")) {
    // The host serves agent.html at the clean path /agent.
    if (p === "/agent/") return Response.redirect(url.origin + "/agent", 308);
    return env.ASSETS.fetch(request);
  }
  if (request.method !== "GET" && !isSameOriginRequest(request, env.APP_ORIGIN)) {
    return json({ error: "Wrong origin" }, 403);
  }

  const user = await signed.getUser(request);
  if (!user) return json({ error: "Sign in required" }, 401);

  await schema(env.DB);
  const profile = await signed.getUser(request, { profile: true }).catch(() => null);
  const row = await agentFor(env.DB, user, profile);

  if (p === "/api/me" && request.method === "GET") {
    return json({ user: { name: profile?.name || null, email: profile?.email || null } });
  }

  if (p === "/api/agent" && request.method === "GET") {
    const agent = readAgent(row);
    const runs = await env.DB.prepare("SELECT * FROM runs WHERE sub = ? ORDER BY created_at DESC LIMIT 20")
      .bind(user.sub)
      .all();
    return json({
      user: { name: profile?.name || null, email: profile?.email || null },
      agent,
      proposals: proposalsFor(agent.stopIds),
      runs: (runs.results || []).map(readRun),
    });
  }

  if (p === "/api/exit" && request.method === "POST") {
    const body = await request.json().catch(() => ({}));
    const text = String(body.text || "").trim().slice(0, 400);
    if (!text) return json({ error: "Write what you want to end." }, 400);
    const agent = readAgent(row);
    const next = plan(agent.stopIds);
    const id = crypto.randomUUID();
    const now = new Date().toISOString();
    await env.DB.prepare(
      "INSERT INTO runs (id, sub, text, vendor, status, events, tail, amount, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)",
    )
      .bind(id, user.sub, text, "Hatchwork", next.waiting ? "waiting" : "running", JSON.stringify(next.head), JSON.stringify(next.tail), next.amount, now)
      .run();
    const saved = await env.DB.prepare("SELECT * FROM runs WHERE id = ? AND sub = ?").bind(id, user.sub).first();
    return json({ run: readRun(saved), blocked: next.blocked });
  }

  const decide = p.match(/^\/api\/runs\/([0-9a-f-]{36})\/decision$/);
  if (decide && request.method === "POST") {
    const body = await request.json().catch(() => ({}));
    const run = await env.DB.prepare("SELECT * FROM runs WHERE id = ? AND sub = ?").bind(decide[1], user.sub).first();
    if (!run) return json({ error: "No such run" }, 404);
    if (run.status !== "waiting") return json({ error: "This run already has an answer." }, 409);

    const yes = body.decision === "approve";
    const agent = readAgent(row);
    const now = new Date().toISOString();
    if (!yes) {
      await env.DB.prepare("UPDATE runs SET status = 'declined', decided_at = ? WHERE id = ? AND sub = ?")
        .bind(now, run.id, user.sub)
        .run();
      return json({ run: { ...readRun({ ...run, status: "declined", decided_at: now }) }, decided: "declined" });
    }

    const events = [...JSON.parse(run.events), ...JSON.parse(run.tail)];
    const result = outcome(agent.stopIds);
    await env.DB.prepare("UPDATE runs SET status = 'done', events = ?, decided_at = ? WHERE id = ? AND sub = ?")
      .bind(JSON.stringify(events), now, run.id, user.sub)
      .run();
    return json({
      run: { ...readRun({ ...run, status: "done", events: JSON.stringify(events), decided_at: now }) },
      decided: "approved",
      trusted: result.grade.trusted,
      failed: result.grade.failed || [],
      report: result.report,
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
  fetch(request, env) {
    return setup(env)(request, env);
  },
};

export { plan };
