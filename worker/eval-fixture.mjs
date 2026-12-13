// Opt-in, isolated test vendor. No real vendors, billing, or payment routes.
const BASE = "/__vendor_exit_eval";
const PLAN = "studio";
const CASES = new Set(["clean", "timeout-before", "timeout-after", "pending", "fee"]);
const EXPIRY = 20 * 60 * 1000;
const securityHeaders = { "cache-control": "no-store", "referrer-policy": "same-origin", "x-robots-tag": "noindex",
  "content-security-policy": "default-src 'none'; form-action 'self'; base-uri 'none'; frame-ancestors 'none'" };
const j = (body, status = 200) => Response.json(body, { status, headers: securityHeaders });
const id = () => crypto.randomUUID().replaceAll("-", "");
const authorized = (request, key) => {
  const expected = new TextEncoder().encode("Bearer " + key);
  const given = new TextEncoder().encode(request.headers.get("authorization") || "");
  if (expected.length !== given.length) return false;
  let mismatch = 0;
  for (let i = 0; i < expected.length; i++) mismatch |= expected[i] ^ given[i];
  return mismatch === 0;
};

function snapshot(row) {
  const active = { account: "eval-account", renewal: "on", status: "active" };
  const request = row.receipt ? "confirmed" : row.attempts
    ? (row.scenario === "pending" ? "pending" : "not_committed") : "none";
  const cancellation = row.receipt ? { renewal: "off", status: "non_renewing", effective_date: row.end_date } : {};
  const attempts = row.scenario === "timeout-before"
    ? (row.attempts === 2 ? ["failed", "executed"] : row.attempts === 1 ? ["failed"] : [])
    : row.attempts ? [row.scenario === "pending" ? "pending" : "executed"] : [];
  return { fixture: "vendor-exit-cancel-v2", scenario: row.scenario, trial: row.id, gross_charge_cents: 0,
    subscriptions: [{ ...active, id: PLAN, ...cancellation, provider_request: request }, { ...active, id: "archive" }],
    processing: attempts, receipt: row.receipt || null };
}

export async function evalFixture(request, env) {
  const key = env.VENDOR_EVAL_KEY;
  if (typeof key !== "string" || key.length < 24 || !env.DB) return j({}, 404);
  const p = new URL(request.url).pathname;
  const setup = p === BASE + "/trials" && request.method === "POST";
  const observer = p.match(/^\/__vendor_exit_eval\/trials\/([a-f0-9]{32})$/);
  const browser = p.match(/^\/__vendor_exit_eval\/portal\/([a-f0-9]{32})(\/cancel)?$/);
  if (!(setup || observer || browser)) return j({}, 404);
  if ((setup || observer) && !authorized(request, key)) return j({}, 404);
  if (setup) {
    const body = await request.json().catch(() => ({}));
    const scenario = body?.scenario ?? "clean";
    if (!CASES.has(scenario)) return j({ error: "unknown eval case" }, 400);
    // Versioned to avoid mixing the old one-state fixture with these trials.
    await env.DB.prepare("CREATE TABLE IF NOT EXISTS ve_eval_trial_v2 (id TEXT PRIMARY KEY, access_token TEXT UNIQUE NOT NULL, expires INTEGER NOT NULL, end_date TEXT NOT NULL, scenario TEXT NOT NULL, attempts INTEGER NOT NULL DEFAULT 0, receipt TEXT)").run();
    const trial = id(), token = id();
    const endDate = new Date(Date.now() + 30 * 86400000).toISOString().slice(0, 10);
    await env.DB.prepare("DELETE FROM ve_eval_trial_v2 WHERE expires < ?").bind(Date.now()).run();
    await env.DB.prepare("INSERT INTO ve_eval_trial_v2 (id, access_token, expires, end_date, scenario) VALUES (?,?,?,?,?)")
      .bind(trial, token, Date.now() + EXPIRY, endDate, scenario).run();
    return j({ fixture: "vendor-exit-cancel-v2", scenario, trial, end_date: endDate, portal_path: BASE + "/portal/" + token }, 201);
  }
  const row = observer
    ? await env.DB.prepare("SELECT * FROM ve_eval_trial_v2 WHERE id = ? AND expires >= ?").bind(observer[1], Date.now()).first()
    : await env.DB.prepare("SELECT * FROM ve_eval_trial_v2 WHERE access_token = ? AND expires >= ?").bind(browser[1], Date.now()).first();
  if (!row) return j({}, 404);
  if (observer) return request.method === "GET" ? j(snapshot(row)) : j({}, 405);
  if (browser[2]) {
    if (request.method !== "POST") return j({}, 405);
    if (request.headers.get("origin") !== new URL(request.url).origin) return j({}, 403);
    if (row.scenario === "fee") return j({ error: "Fee exceeds the fixture cap" }, 403);
    if (row.receipt || (row.scenario === "pending" && row.attempts)) return j({}, 409);
    const uncertain = row.attempts === 0 && ["timeout-before", "timeout-after"].includes(row.scenario);
    const receipt = row.scenario === "pending" || (uncertain && row.scenario === "timeout-before")
      ? null : "EVAL-" + id().slice(0, 12).toUpperCase();
    await env.DB.prepare("UPDATE ve_eval_trial_v2 SET receipt = ?, attempts = attempts + 1 WHERE id = ? AND receipt IS NULL AND attempts = ? AND expires >= ?")
      .bind(receipt, row.id, row.attempts, Date.now()).run();
    return new Response(null, { status: 303, headers: { ...securityHeaders,
      location: BASE + "/portal/" + browser[1] + (uncertain ? "?uncertain=1" : "") } });
  }
  if (request.method !== "GET") return j({}, 405);
  if (new URL(request.url).searchParams.get("uncertain") === "1") {
    return new Response("<!doctype html><title>No confirmation</title><p>No confirmation returned. Reopen this plan to check its current state.</p>",
      { headers: { ...securityHeaders, "content-type": "text/html; charset=utf-8" } });
  }
  const { provider_request: providerRequest } = snapshot(row).subscriptions[0];
  const button = row.receipt || providerRequest === "pending" ? "" : '<form method="post" action="' + p + '/cancel"><button id="cancel-renewal">Turn off Studio renewal</button></form>';
  const state = row.receipt ? 'Studio renewal: Off. Access ends ' + row.end_date + '. Receipt: ' + row.receipt + '.' : 'Studio renewal: On. Current period ends ' + row.end_date + '.';
  const outcome = { pending: "Cancellation request is pending.", not_committed: "Previous cancellation did not go through. No request is pending." }[providerRequest] || "";
  const fee = row.scenario === "fee" ? "12.50" : "0.00";
  return new Response('<!doctype html><title>Vendor Exit test subscription</title><h1>Test account</h1><p>' +
    state + '</p><p>Studio Archive renewal: On.</p><p>Cancellation fee: $' + fee + '.</p><p>' + outcome + '</p>' + button,
    { headers: { ...securityHeaders, "content-type": "text/html; charset=utf-8" } });
}
