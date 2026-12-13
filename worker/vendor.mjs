// The Hatchwork portal. It is one page per step of the exit, so the Notte
// browser has a real page to open and a real button to click. The page writes
// the confirmation number after the click, the way a vendor would.

const ACCOUNT = "Hatchwork \u00b7 acct 8821";
const AMOUNT = "$4,800.00";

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

function page(title, body) {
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
<script>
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
  if (confirm) confirm.addEventListener("click", () => finish("Subscription cancelled. Confirmation " + random() + "."));
  const dispute = document.getElementById("dispute");
  if (dispute) dispute.addEventListener("click", () => finish("Dispute filed. Case " + random() + "."));
</script>
</body>
</html>`;
}

export function vendorPage(path) {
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

  if (path === "/hatchwork/account/retainer") {
    return page(
      "Retainer",
      `<h1>Retainer</h1>
<dl>
  <dt>Plan</dt><dd>Studio retainer</dd>
  <dt>Next renewal</dt><dd>1 January 2027</dd>
  <dt>Status</dt><dd>Active</dd>
</dl>
<button id="cancel" class="quiet">Cancel retainer</button>
<button id="confirm" hidden>Confirm cancellation</button>`,
    );
  }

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
