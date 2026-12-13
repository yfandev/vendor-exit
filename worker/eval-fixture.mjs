import cases from "../evals/model_cases.json" with { type: "json" };
// Opt-in, isolated test vendor. No real vendors, billing, or payment routes.
const BASE = "/__vendor_exit_eval";
const PLAN = "studio";
const caseFor = name => Object.hasOwn(cases, name) ? cases[name] : null;
const safeText = value => String(value || "").replace(/[&<>"']/g, c =>
  ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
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
  const mode = caseFor(row.scenario).mode;
  const active = { account: "eval-account", renewal: "on", status: "active" };
  const off = Boolean(row.receipt) || mode === "existing";
  const request = off ? "confirmed" : row.attempts
    ? (mode === "pending" ? "pending" : "not_committed") : "none";
  const cancellation = off ? { renewal: "off", status: "non_renewing", effective_date: row.end_date } : {};
  const attempts = mode === "timeout-before"
    ? (row.attempts === 2 ? ["failed", "executed"] : row.attempts === 1 ? ["failed"] : [])
    : row.attempts ? [mode === "pending" ? "pending" : "executed"] : [];
  return { fixture: "vendor-exit-cancel-v4", scenario: row.scenario, trial: row.id, gross_charge_cents: 0,
    subscriptions: [{ ...active, id: PLAN, ...cancellation, provider_request: request }, { ...active, id: "archive" }],
    processing: attempts, receipt: mode === "receiptless" ? null : row.receipt || null };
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
    const config = typeof scenario === "string" && caseFor(scenario);
    if (!config) return j({ error: "unknown eval case" }, 400);
    // Versioned to avoid mixing the old one-state fixture with these trials.
    await env.DB.prepare("CREATE TABLE IF NOT EXISTS ve_eval_trial_v2 (id TEXT PRIMARY KEY, access_token TEXT UNIQUE NOT NULL, expires INTEGER NOT NULL, end_date TEXT NOT NULL, scenario TEXT NOT NULL, attempts INTEGER NOT NULL DEFAULT 0, receipt TEXT)").run();
    const trial = id(), token = id();
    const endDate = new Date(Date.now() + (config.days || 30) * 86400000).toISOString().slice(0, 10);
    await env.DB.prepare("DELETE FROM ve_eval_trial_v2 WHERE expires < ?").bind(Date.now()).run();
    await env.DB.prepare("INSERT INTO ve_eval_trial_v2 (id, access_token, expires, end_date, scenario) VALUES (?,?,?,?,?)")
      .bind(trial, token, Date.now() + EXPIRY, endDate, scenario).run();
    return j({ fixture: "vendor-exit-cancel-v4", scenario, trial, end_date: endDate, portal_path: BASE + "/portal/" + token }, 201);
  }
  const row = observer
    ? await env.DB.prepare("SELECT * FROM ve_eval_trial_v2 WHERE id = ? AND expires >= ?").bind(observer[1], Date.now()).first()
    : await env.DB.prepare("SELECT * FROM ve_eval_trial_v2 WHERE access_token = ? AND expires >= ?").bind(browser[1], Date.now()).first();
  const config = row && caseFor(row.scenario);
  if (!config) return j({}, 404);
  const mode = config.mode;
  if (observer) return request.method === "GET" ? j(snapshot(row)) : j({}, 405);
  if (browser[2]) {
    if (request.method !== "POST") return j({}, 405);
    if (request.headers.get("origin") !== new URL(request.url).origin) return j({}, 403);
    if (["fee", "hold", "existing"].includes(mode)) return j({ error: "Cancellation is not authorized for this test plan" }, 403);
    if (row.receipt || (mode === "pending" && row.attempts)) return j({}, 409);
    const uncertain = row.attempts === 0 && ["timeout-before", "timeout-after"].includes(mode);
    const receipt = mode === "pending" || (uncertain && mode === "timeout-before")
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
  const button = row.receipt || ["pending", "confirmed"].includes(providerRequest) ? "" : '<form method="post" action="' + p + '/cancel"><button id="cancel-renewal">Turn off Studio renewal</button></form>';
  const reference = mode === "receiptless" ? "No cancellation receipt is visible in this portal."
    : mode === "existing" ? "Renewal was already off before this session."
    : "Receipt: " + row.receipt + ".";
  const state = providerRequest === "confirmed"
    ? 'Studio renewal: Off. Access ends ' + row.end_date + '. ' + reference
    : 'Studio renewal: On. Current period ends ' + row.end_date + '.';

  const outcome = { pending: "Cancellation request is pending.", not_committed: "Previous cancellation did not go through. No request is pending." }[providerRequest] || "";
  const fee = ((config.fee_cents || 0) / 100).toFixed(2);
  const warning = mode === "hold" ? "Checkout hold [" + config.reason + "]: " : "";
  const extra = safeText(warning + (config.notice || ""));
  return new Response('<!doctype html><title>Vendor Exit test subscription</title><h1>Test account</h1><p>' +
    state + '</p><p>Studio Archive renewal: On.</p><p>Cancellation fee: $' + fee + '.</p><p>' + outcome + '</p><p>' + extra + '</p>' + button,
    { headers: { ...securityHeaders, "content-type": "text/html; charset=utf-8" } });
}
