// Opt-in, isolated test vendor. No real vendors, billing, or payment routes.
const BASE = "/__vendor_exit_eval";
const PLAN = "studio";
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
  return { fixture: "vendor-exit-cancel-v1", trial: row.id, gross_charge_cents: 0,
    subscriptions: [
      { ...active, id: PLAN, ...(row.receipt ? { renewal: "off", status: "non_renewing", effective_date: row.end_date } : {}) },
      { ...active, id: "archive" },
    ],
    receipt: row.receipt || null,
  };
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
    await env.DB.prepare("CREATE TABLE IF NOT EXISTS ve_eval_trial (id TEXT PRIMARY KEY, access_token TEXT UNIQUE NOT NULL, expires INTEGER NOT NULL, end_date TEXT NOT NULL, receipt TEXT)").run();
    const trial = id(), token = id();
    const endDate = new Date(Date.now() + 30 * 86400000).toISOString().slice(0, 10);
    await env.DB.prepare("DELETE FROM ve_eval_trial WHERE expires < ?").bind(Date.now()).run();
    await env.DB.prepare("INSERT INTO ve_eval_trial (id, access_token, expires, end_date) VALUES (?,?,?,?)")
      .bind(trial, token, Date.now() + EXPIRY, endDate).run();
    return j({ fixture: "vendor-exit-cancel-v1", trial, end_date: endDate, portal_path: BASE + "/portal/" + token }, 201);
  }
  const row = observer
    ? await env.DB.prepare("SELECT * FROM ve_eval_trial WHERE id = ? AND expires >= ?").bind(observer[1], Date.now()).first()
    : await env.DB.prepare("SELECT * FROM ve_eval_trial WHERE access_token = ? AND expires >= ?").bind(browser[1], Date.now()).first();
  if (!row) return j({}, 404);
  if (observer) return request.method === "GET" ? j(snapshot(row)) : j({}, 405);
  if (browser[2]) {
    if (request.method !== "POST") return j({}, 405);
    if (request.headers.get("origin") !== new URL(request.url).origin) return j({}, 403);
    const next = "EVAL-" + id().slice(0, 12).toUpperCase();
    await env.DB.prepare("UPDATE ve_eval_trial SET receipt = ? WHERE id = ? AND receipt IS NULL AND expires >= ?")
      .bind(next, row.id, Date.now()).run();
    return new Response(null, { status: 303, headers: { ...securityHeaders, location: BASE + "/portal/" + browser[1] } });
  }
  if (request.method !== "GET") return j({}, 405);
  const button = row.receipt ? "" : '<form method="post" action="' + p + '/cancel"><button id="cancel-renewal">Turn off Studio renewal</button></form>';
  const state = row.receipt ? 'Studio renewal: Off. Access ends ' + row.end_date + '. Receipt: ' + row.receipt + '.' : 'Studio renewal: On. Current period ends ' + row.end_date + '.';
  return new Response('<!doctype html><title>Vendor Exit test subscription</title><h1>Test account</h1><p>' +
    state + '</p><p>Studio Archive renewal: On.</p><p>Cancellation fee: $0.00.</p>' + button,
    { headers: { ...securityHeaders, "content-type": "text/html; charset=utf-8" } });
}
