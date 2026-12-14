// Runs inside the authenticated Stripe tab. Keep every helper inside this
// function because chrome.scripting.executeScript serializes the function alone.
export function stripePortal(account, action = "inspect", approvedFingerprint = null) {
  const blocked = (message) => ({ status: "blocked", message });
  const clean = (value) => String(value ?? "").replace(/\s+/g, " ").trim();
  const linesOf = (value) => String(value ?? "").split(/\r?\n/).map(clean).filter(Boolean);
  const ariaLabel = (element) => clean(element.getAttribute("aria-label"));
  const enabled = (button) => !button.disabled && button.getAttribute("aria-disabled") !== "true";
  const visible = (element) => {
    if (!element.getClientRects().length || element.closest('[hidden], [aria-hidden="true"]')) return false;
    const style = getComputedStyle(element);
    return style.visibility === "visible" && style.display !== "none";
  };

  const page = new URL(location.href);
  if (page.origin !== "https://billing.stripe.com" || page.username || page.password) {
    return blocked("Open the official Stripe billing portal from Cursor.");
  }
  if (!["inspect", "verify", "redeem", "cancel"].includes(action)) {
    return blocked("This portal action is unavailable.");
  }

  const accounts = new Set(
    [...document.querySelectorAll("aside")]
      .filter(visible)
      .flatMap((aside) => aside.innerText.match(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi) ?? [])
      .map((email) => email.toLowerCase()),
  );
  const expected = String(account ?? "").trim().toLowerCase();
  if (accounts.size === 0) {
    return blocked("Widen the desktop Stripe tab until the billing account is visible, then try again.");
  }
  if (accounts.size !== 1 || !accounts.has(expected)) {
    return blocked("Confirm the intended billing account inside the Stripe portal.");
  }

  const returnLinks = [...document.querySelectorAll("a[href]")]
    .filter((link) => visible(link) && (ariaLabel(link) || clean(link.innerText)) === "Return to Cursor");
  if (returnLinks.length !== 1) {
    return blocked("Could not verify Cursor as the merchant in this portal.");
  }
  let merchant;
  try {
    merchant = new URL(returnLinks[0].href, page.origin);
  } catch {
    return blocked("Could not verify Cursor as the merchant in this portal.");
  }
  if (!["https://cursor.com", "https://www.cursor.com", "https://cursor.sh"].includes(merchant.origin)
    || merchant.username || merchant.password) {
    return blocked("Could not verify Cursor as the merchant in this portal.");
  }

  // Extract the Stripe subscription ID only. A session URL or query string is
  // a credential and must never be sent to the extension or the website.
  const subscription = page.pathname.match(
    /^\/p\/session\/subscriptions\/(sub_[A-Za-z0-9]+)(?:\/[A-Za-z0-9_-]+)*\/?$/,
  )?.[1];
  if (!subscription) {
    return {
      status: "navigate",
      message: "Open the Cursor Pro Plus subscription details in this portal.",
    };
  }

  const mains = [...document.querySelectorAll("main")].filter(visible);
  if (mains.length !== 1) {
    return blocked("Could not identify a single billing plan panel.");
  }
  const main = mains[0];
  const lines = linesOf(main.innerText);
  const buttonLabel = (button) => {
    const label = ariaLabel(button);
    if (label) return label;
    const [first, extra, ...rest] = linesOf(button.innerText);
    const hiddenProgress = extra === "Confirming..." && [...button.querySelectorAll('[aria-hidden="true"]')]
      .some((node) => clean(node.innerText) === extra);
    if (!rest.length && (!extra || ["Loading…", "Loading..."].includes(extra) || hiddenProgress)) return first;
    return null;
  };
  const buttons = (name) => [...main.querySelectorAll('button, [role="button"]')]
    .filter((button) => visible(button) && buttonLabel(button) === name);
  const plan = "Cursor Pro Plus";
  const pending = (message) => ({ status: "pending", subscription, plan, message });

  function isoDate(value) {
    const parts = value.match(/^([A-Za-z]+) (\d{1,2}), (\d{4})$/);
    if (!parts) return null;
    const months = [
      "January", "February", "March", "April", "May", "June",
      "July", "August", "September", "October", "November", "December",
    ];
    const month = months.findIndex((name) => name === parts[1] || name.slice(0, 3) === parts[1]);
    if (month < 0) return null;
    const date = new Date(Date.UTC(Number(parts[3]), month, Number(parts[2])));
    return date.getUTCFullYear() === Number(parts[3])
      && date.getUTCMonth() === month && date.getUTCDate() === Number(parts[2])
      ? date.toISOString().slice(0, 10)
      : null;
  }

  if (lines.includes("Review your changes")) {
    if (action === "verify") {
      return pending("Refresh the subscription details to verify the billing result.");
    }
    if (!lines.includes(plan) || lines.filter((line) => line === "Review your changes").length !== 1) {
      return blocked("This cancellation review does not match Cursor Pro Plus.");
    }
    const dates = lines.flatMap((line) => {
      const match = line.match(/^Your plan stays active until (.+)\.$/);
      return match ? [isoDate(match[1])] : [];
    });
    if (dates.length !== 1 || !dates[0]) {
      return blocked("The cancellation effective date could not be verified.");
    }
    const effectiveDate = dates[0];
    const redeemButtons = buttons("Redeem offer");
    const hasOffer = lines.some((line) =>
      /special offer|off your next invoice|for your next charge/i.test(line))
      || redeemButtons.length > 0;
    let offer = null;
    if (hasOffer) {
      const amounts = lines.flatMap((line) => {
        const match = line.match(/^(\$\d+\.\d{2}) for your next charge, then (\$\d+\.\d{2}\/month)$/);
        return match ? [match.slice(1)] : [];
      });
      const detail = "50% off your next invoice";
      if (!lines.includes("SPECIAL OFFER") || !lines.includes(detail)
        || amounts.length !== 1 || redeemButtons.length !== 1) {
        return blocked("The one-invoice discount terms could not be verified.");
      }
      const [nextPrice, regularPrice] = amounts[0];
      const priceInCents = (price) => Number(price.slice(1).split("/")[0].replace(".", ""));
      const monthlyCents = priceInCents(regularPrice);
      if (!Number.isSafeInteger(monthlyCents) || monthlyCents <= 1
        || Math.round(monthlyCents / 2) !== priceInCents(nextPrice)) {
        return blocked("The discounted invoice does not match the advertised rate.");
      }
      offer = { nextPrice, regularPrice, detail };
    }

    const fingerprint = JSON.stringify([subscription, plan, effectiveDate, offer]);
    if (action === "inspect") {
      return { status: "review", fingerprint, subscription, plan, effectiveDate, offer };
    }
    if (fingerprint !== approvedFingerprint) {
      return blocked("The billing terms changed. Review them again before confirming.");
    }
    const targets = action === "redeem" ? redeemButtons : buttons("Cancel plan");
    if (targets.length !== 1 || !enabled(targets[0])) {
      return blocked("Could not identify one enabled confirmation button.");
    }
    targets[0].click();
    return { status: "submitted" };
  }

  if (action === "redeem" || action === "cancel") {
    return blocked("Open Cursor’s cancellation review before confirming.");
  }
  if (lines.includes("Plan canceled")) {
    return pending("Reopen the subscription details to verify the cancellation.");
  }
  const ends = lines.filter((line) => line.startsWith("Ends "));
  const reactivateLinks = [...main.querySelectorAll("a[href]")]
    .filter((link) => visible(link) && buttonLabel(link) === "Reactivate plan");
  if (ends.length || reactivateLinks.length || lines.includes("No charges scheduled")) {
    const details = "/p/session/subscriptions/" + subscription;
    const endDate = ends.length === 1 ? isoDate(ends[0].slice("Ends ".length)) : null;
    const conflictingState = lines.some((line) =>
      line === "Cancel plan" || line.startsWith("Your plan will end on ")
      || /^(?:Renews |\$\d+\.\d{2} due )/.test(line));
    const unverified = "The scheduled cancellation could not be verified in the plan details.";
    if (![details, details + "/"].includes(page.pathname) || !lines.includes(plan)
      || !lines.includes("No charges scheduled") || !endDate || conflictingState
      || reactivateLinks.length !== 1 || !enabled(reactivateLinks[0]) || buttons("Reactivate plan").length) {
      return pending(unverified);
    }
    try {
      const reactivate = new URL(reactivateLinks[0].href, page.origin);
      if (reactivate.origin !== page.origin || reactivate.username || reactivate.password
        || reactivate.pathname !== details + "/reactivate") {
        return pending(unverified);
      }
    } catch {
      return pending(unverified);
    }
    // The caller still has to match this subscription and date to the approval.
    return { status: "cancelled", subscription, plan, effectiveDate: endDate, offer: null };
  }
  if (lines.includes(plan) && lines.includes("Cancellation scheduled")) {
    const renewButtons = [...buttons("Renew plan"), ...buttons("Resume plan")];
    const dates = lines.flatMap((line) => {
      const match = line.match(/^Your plan will end on (.+)\.$/);
      return match ? [isoDate(match[1])] : [];
    });
    if (dates.length === 1 && dates[0] && renewButtons.length === 1 && enabled(renewButtons[0])) {
      // The caller matches the observed subscription and date to its approval.
      return { status: "cancelled", subscription, plan, effectiveDate: dates[0], offer: null };
    }
    return pending("The scheduled cancellation could not be verified in the plan details.");
  }
  if (lines.includes("Special offer redeemed")) {
    return pending("Reopen the subscription details to verify the next invoice.");
  }
  if (lines.includes(plan) && lines.includes("Active discounts")
    && lines.some((line) => /^Loyalty discount 50$/i.test(line))) {
    const invoices = lines.flatMap((line) => {
      const match = line.match(/^(\$\d+\.\d{2}) due (.+)$/);
      return match ? [[match[1], isoDate(match[2])]] : [];
    });
    if (invoices.length === 1 && invoices[0][1]) {
      const [nextPrice, effectiveDate] = invoices[0];
      return {
        status: "retained",
        subscription,
        plan,
        effectiveDate,
        offer: { nextPrice, detail: "Loyalty discount 50" },
      };
    }
  }
  return pending("The portal has not independently verified a billing change.");
}
