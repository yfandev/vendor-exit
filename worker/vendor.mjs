// The Hatchwork portal. It is one page per step of the exit, so the Notte
// browser has a real page to open and a real button to click.
//
// The retainer is a real record in the database. Each live run opens a fresh
// sandbox subscription, and the Confirm cancellation click changes that record
// on the server before the page says "cancelled". Reloading the page, or reading
// the record directly, shows the state the vendor holds, not what the agent said.

const ACCOUNT = "Hatchwork \u00b7 acct 8821";
const AMOUNT = "$4,800.00";
const CODE = "ABCDEFGHJKLMNPQRSTUVWXYZ0123456789";

function code(length) {
  const bytes = crypto.getRandomValues(new Uint8Array(length));
  return [...bytes].map((b) => CODE[b % CODE.length]).join("");
}

const escapeHtml = (value) => String(value ?? "").replace(/[&<>"']/g, (c) =>
  ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);

export const SANDBOX_ID = /^SBX-[A-Z0-9]{6}$/;

async function subscriptionTable(db) {
  await db.prepare("CREATE TABLE IF NOT EXISTS hatchwork_subscriptions (id TEXT PRIMARY KEY, status TEXT NOT NULL, confirmation TEXT, created_at TEXT NOT NULL, changed_at TEXT)").run();
}

// A fresh test subscription. The newest one is the one the portal shows.
export async function openSandbox(db) {
  await subscriptionTable(db);
  const row = { id: "SBX-" + code(6), status: "active", confirmation: null, created_at: new Date().toISOString(), changed_at: null };
  await db.prepare("INSERT INTO hatchwork_subscriptions (id, status, confirmation, created_at) VALUES (?, ?, NULL, ?)")
    .bind(row.id, row.status, row.created_at).run();
  return row;
}

export async function readSubscription(db, id) {
  await subscriptionTable(db);
  if (id !== undefined) {
    if (!SANDBOX_ID.test(String(id))) return null;
    return (await db.prepare("SELECT * FROM hatchwork_subscriptions WHERE id = ?").bind(id).first()) || null;
  }
  return (await db.prepare("SELECT * FROM hatchwork_subscriptions ORDER BY created_at DESC LIMIT 1").first()) || null;
}

// The retainer page shows the newest subscription, so only one run may open
// and cancel one at a time. Taking the lock is one statement: it succeeds when
// the lock is free, expired, or already held by the same run.
const PORTAL_LOCK = "hatchwork-retainer";

export async function takePortal(db, holder, ttlMs, now = Date.now()) {
  await db.prepare("CREATE TABLE IF NOT EXISTS portal_locks (name TEXT PRIMARY KEY, holder TEXT NOT NULL, expires INTEGER NOT NULL)").run();
  const taken = await db.prepare(
    "INSERT INTO portal_locks (name, holder, expires) VALUES (?, ?, ?) " +
    "ON CONFLICT(name) DO UPDATE SET holder = excluded.holder, expires = excluded.expires " +
    "WHERE portal_locks.expires < ? OR portal_locks.holder = excluded.holder",
  ).bind(PORTAL_LOCK, holder, now + ttlMs, now).run();
  return Boolean(taken?.meta?.changes ?? taken?.changes);
}

export async function releasePortal(db, holder) {
  await db.prepare("CREATE TABLE IF NOT EXISTS portal_locks (name TEXT PRIMARY KEY, holder TEXT NOT NULL, expires INTEGER NOT NULL)").run();
  await db.prepare("DELETE FROM portal_locks WHERE name = ? AND holder = ?").bind(PORTAL_LOCK, holder).run();
}

// Only an active subscription can be cancelled, and only once.
export async function cancelSubscription(db, id) {
  if (!SANDBOX_ID.test(String(id))) return { ok: false };
  await subscriptionTable(db);
  const confirmation = "BL-" + code(6);
  const changed = await db.prepare("UPDATE hatchwork_subscriptions SET status = 'cancelled', confirmation = ?, changed_at = ? WHERE id = ? AND status = 'active'")
    .bind(confirmation, new Date().toISOString(), id).run();
  if (!(changed?.meta?.changes ?? changed?.changes)) return { ok: false };
  return { ok: true, confirmation };
}

const style = `
  :root { color-scheme: light; }
  body { margin: 0; font: 16px/1.5 system-ui, -apple-system, "Segoe UI", sans-serif; background: #f6f5f2; color: #14171a; }
  main { max-width: 560px; margin: 48px auto; padding: 32px; background: #fff; border: 1px solid #e3e0d9; border-radius: 14px; }
  h1 { font-size: 20px; margin: 0 0 4px; }
  .vendor { font-size: 13px; letter-spacing: .08em; text-transform: uppercase; color: #6b6a66; margin: 0 0 24px; }
  dl { margin: 0 0 24px; display: grid; grid-template-columns: 1fr auto; gap: 8px 16px; font-variant-numeric: tabular-nums; }
  dt { color: #6b6a66; }
  dd { margin: 0; text-align: right; }
  .total { font-weight: 600; font-size: 18px; }
  button { font: inherit; padding: 12px 18px; border-radius: 10px; border: 1px solid #14171a; background: #14171a; color: #fff; cursor: pointer; }
  button.quiet { background: #fff; color: #14171a; }
  textarea { width: 100%; min-height: 72px; font: inherit; padding: 10px; border: 1px solid #d7d3ca; border-radius: 10px; margin: 0 0 16px; }
  .done { font-weight: 600; }
  .note { color: #6b6a66; font-size: 14px; }
`;

function page(title, body, script = true) {
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<title>${title} · Hatchwork</title>
<meta name="robots" content="noindex">
<style>${style}</style>
</head>
<body>
<main>
<p class="vendor">Hatchwork</p>
${body}
</main>
${script ? `<script>
  const finish = (text) => {
    const main = document.querySelector("main");
    main.textContent = "";
    const h = document.createElement("h1");
    h.textContent = "Done";
    const p = document.createElement("p");
    p.className = "done";
    p.textContent = text;
    main.append(h, p);
  };
  const random = () => {
    const chars = "ABCDEFGHJKLMNPQRSTUVWXYZ0123456789";
    const bytes = crypto.getRandomValues(new Uint8Array(6));
    return "BL-" + [...bytes].map((b) => chars[b % chars.length]).join("");
  };
  const pay = document.getElementById("pay");
  if (pay) pay.addEventListener("click", () => finish("Payment sent. Confirmation " + random() + "."));
  const cancel = document.getElementById("cancel");
  if (cancel) cancel.addEventListener("click", () => {
    const confirm = document.getElementById("confirm");
    if (confirm) confirm.hidden = false;
  });
  const confirm = document.getElementById("confirm");
  // The server changes the record first. The request is synchronous so the
  // page text is final the moment the click returns.
  if (confirm) confirm.addEventListener("click", () => {
    let result = null;
    try {
      const xhr = new XMLHttpRequest();
      xhr.open("POST", "/hatchwork/account/retainer/cancel", false);
      xhr.setRequestHeader("content-type", "application/json");
      xhr.send(JSON.stringify({ account: confirm.dataset.account || "" }));
      if (xhr.status === 200) result = JSON.parse(xhr.responseText);
    } catch {
      result = null;
    }
    if (result && result.ok && result.confirmation) {
      finish("Subscription cancelled. Confirmation " + result.confirmation + ".");
    } else {
      finish("The cancellation did not go through. The retainer is still active.");
    }
  });
  const dispute = document.getElementById("dispute");
  if (dispute) dispute.addEventListener("click", () => finish("Dispute filed. Case " + random() + "."));
</script>` : ""}
</body>
</html>`;
}

// With readOnly the page shows the record only: no buttons and no script.
function retainerPage(sub, readOnly = false) {
  if (!sub) {
    return page(
      "Retainer",
      `<h1>Retainer</h1>
<p class="note">No sandbox subscription is open. Start a live run to open one.</p>`,
    );
  }
  const cancelled = sub.status === "cancelled";
  const account = escapeHtml(sub.id);
  const actions = cancelled || readOnly ? "" : `<button id="cancel" class="quiet">Cancel retainer</button>
<button id="confirm" data-account="${account}" hidden>Confirm cancellation</button>`;
  return page(
    "Retainer",
    `<h1>Retainer</h1>
<dl>
  <dt>Plan</dt><dd>Studio retainer</dd>
  <dt>Account</dt><dd id="account">${account}</dd>
  <dt>Next renewal</dt><dd>${cancelled ? "None" : "1 January 2027"}</dd>
  <dt>Status</dt><dd id="status">${cancelled ? "Cancelled" : "Active"}</dd>
</dl>
${cancelled ? `<p class="done">Subscription cancelled. Confirmation ${escapeHtml(sub.confirmation)}.</p>` : actions}`,
    Boolean(actions),
  );
}

export function vendorPage(path, sub, { readOnly = false } = {}) {
  if (path === "/hatchwork/account" || path === "/hatchwork/account/invoice") {
    const paying = path.endsWith("/invoice");
    return page(
      "Final invoice",
      `<h1>Final invoice</h1>
<dl>
  <dt>Invoice</dt><dd>HW-2291</dd>
  <dt>Period</dt><dd>November 2026</dd>
  <dt>Amount due</dt><dd class="total">${AMOUNT}</dd>
  <dt>Pay from</dt><dd>${ACCOUNT}</dd>
</dl>
<button id="pay">Pay invoice</button>
${paying ? "" : '<p class="note">The retainer renews monthly until it is cancelled.</p>'}`,
    );
  }

  if (path === "/hatchwork/account/retainer") return retainerPage(sub, readOnly);

  if (path === "/hatchwork/disputes") {
    return page(
      "Disputes",
      `<h1>File a dispute</h1>
<p class="note">Attach the cancellation confirmation from the retainer page.</p>
<textarea id="evidence" placeholder="Cancellation confirmation"></textarea>
<button id="dispute">File a dispute</button>`,
    );
  }

  return null;
}

// One vendor: Hatchwork. A second vendor gets its own path and its own pages.
export const VENDOR_PATHS = ["/hatchwork/account", "/hatchwork/account/invoice", "/hatchwork/account/retainer", "/hatchwork/disputes"];

export { ACCOUNT, AMOUNT };
