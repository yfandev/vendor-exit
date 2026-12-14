// Coordinator for the private Cursor cancellation pilot. The browser adapter
// reads the official billing UI and owns the authenticated session. The journal
// survives a process restart, so an ambiguous submission is never retried.
import { createHash } from "node:crypto";
import { lstat, mkdir, open } from "node:fs/promises";
import { join } from "node:path";

const BILLING_ORIGINS = new Set([
  "https://cursor.com",
  "https://www.cursor.com",
  "https://billing.stripe.com",
]);
const REVIEW_TTL_MS = 10 * 60 * 1000;

const field = (value) => typeof value === "string" && value.trim().length > 0;
const accountKey = (value) => value.trim().toLowerCase();
const hash = (value) => createHash("sha256").update(JSON.stringify(value)).digest("hex");
const blocked = (reason) => ({ status: "blocked", reason });
const unverified = () => ({
  status: "unverified",
  reason: "Cancellation could not be verified. Check billing status before taking another action.",
});

function validDate(value) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value ?? "")) return false;
  const day = Date.parse(value);
  return Number.isFinite(day) && new Date(day).toISOString().slice(0, 10) === value;
}

async function readTarget(browser, expected) {
  let page;
  try {
    page = await browser.read();
  } catch {
    return blocked("Billing status could not be read from the authenticated browser.");
  }
  if (!BILLING_ORIGINS.has(page?.origin)) {
    return blocked("The browser is outside the supported Cursor billing origins.");
  }
  if (!field(expected?.account) || !field(page.account)
    || accountKey(page.account) !== accountKey(expected.account)
    || !field(expected.subscription) || page.subscription !== expected.subscription
    || !field(expected.session) || page.session !== expected.session) {
    return blocked("The billing account, subscription, or session does not match the selected target.");
  }
  return { page };
}

export async function previewCursorCancellation(browser, expectedTarget, now = Date.now()) {
  const result = await readTarget(browser, expectedTarget);
  if (!result.page) return result;
  const { page } = result;
  if (["cancel_scheduled", "cancelled"].includes(page.state) && validDate(page.cancellationDate)) {
    return { status: page.state === "cancel_scheduled" ? "scheduled" : "cancelled", date: page.cancellationDate };
  }
  if (page.pendingDowngrade === true) {
    return blocked("A downgrade is already scheduled. Review it separately before changing renewal.");
  }
  if (page.offer === true) {
    return blocked("A retention offer needs a separate owner decision.");
  }
  if (page.state !== "renewing" || page.pendingDowngrade !== false || page.offer !== false
    || !field(page.plan) || !field(page.price) || !validDate(page.renewalDate)
    || !Number.isFinite(now)) {
    return blocked("The current plan, renewal date, and cancellation options could not be verified.");
  }
  const terms = {
    origin: page.origin,
    account: accountKey(page.account),
    session: page.session,
    subscription: page.subscription,
    plan: page.plan.trim(),
    price: page.price.trim(),
    renewalDate: page.renewalDate,
  };
  return { status: "ready", approval: { terms, reviewedAt: now } };
}

async function claim(journalDir, terms, now) {
  await mkdir(journalDir, { recursive: true, mode: 0o700 });
  const directory = await lstat(journalDir);
  if (!directory.isDirectory() || (directory.mode & 0o077) !== 0
    || (process.getuid && directory.uid !== process.getuid())) {
    throw new Error("Use a private journal directory owned by the pilot operator.");
  }
  const key = hash([terms.account, terms.subscription]);
  try {
    const file = await open(join(journalDir, key + ".json"), "wx", 0o600);
    try {
      await file.writeFile(JSON.stringify({ reviewedTerms: hash(terms), attemptedAt: new Date(now).toISOString() }) + "\n");
      await file.sync();
    } finally {
      await file.close();
    }
    return true;
  } catch (error) {
    if (error.code === "EEXIST") return false;
    throw error;
  }
}

function validApproval(approval, decision, now) {
  return approval?.decision === decision && approval.terms
    && Number.isFinite(approval.reviewedAt) && Number.isFinite(now)
    && approval.reviewedAt <= now && now - approval.reviewedAt <= REVIEW_TTL_MS;
}

export async function submitCursorCancellation({
  browser, expectedTarget, approval, journalDir, now = Date.now(),
}) {
  if (!validApproval(approval, "cancel-renewal", now)) {
    return blocked("A current, explicit approval to cancel renewal is required.");
  }

  const current = await previewCursorCancellation(browser, expectedTarget, now);
  if (current.status !== "ready") return current;
  const { terms } = current.approval;
  if (hash(terms) !== hash(approval.terms)) {
    return blocked("Subscription terms changed after review. Review the current terms before approving.");
  }

  try {
    if (!await claim(journalDir, terms, now)) return unverified();
  } catch {
    return blocked("The cancellation attempt could not be recorded. No submission was attempted.");
  }

  // The adapter rechecks the matching confirmation control before clicking.
  // Even if its response is lost, only an independent readback can prove the
  // outcome. The journal claim is deliberately retained on an uncertain result.
  try {
    await browser.submit(terms);
  } catch {
    // The click may already have reached the vendor.
  }

  const verified = await readTarget(browser, expectedTarget);
  const page = verified.page;
  if (page?.cancellationDate !== terms.renewalDate) return unverified();
  if (page.state === "cancel_scheduled") return { status: "scheduled", date: page.cancellationDate };
  if (page.state === "cancelled") return { status: "cancelled", date: page.cancellationDate };
  return unverified();
}

function monthlyPlan(page) {
  if (page.state !== "renewing" || page.pendingDowngrade !== false || page.interval !== "month"
    || !field(page.plan) || !/^[A-Z]{3}$/.test(page.currency ?? "")
    || !Number.isSafeInteger(page.regularPriceMinor) || page.regularPriceMinor <= 0
    || !validDate(page.renewalDate)) {
    return null;
  }
  return {
    plan: page.plan.trim(),
    interval: page.interval,
    currency: page.currency,
    regularPriceMinor: page.regularPriceMinor,
    renewalDate: page.renewalDate,
  };
}

export async function previewCursorRetention(browser, expectedTarget, now = Date.now()) {
  const { page, ...problem } = await readTarget(browser, expectedTarget);
  if (!page) return problem;
  const plan = monthlyPlan(page);
  const offer = page.retention;
  if (!plan || !offer || offer.samePlan !== true || offer.discountedInvoices !== 1
    || offer.afterPriceMinor !== plan.regularPriceMinor
    || !Number.isSafeInteger(offer.nextPriceMinor) || offer.nextPriceMinor <= 0
    || offer.nextPriceMinor >= plan.regularPriceMinor || !Number.isFinite(now)) {
    return blocked("The offer does not establish a discount on one invoice of the same monthly plan.");
  }
  return {
    status: "ready",
    approval: {
      terms: {
        origin: page.origin,
        account: accountKey(page.account),
        subscription: page.subscription,
        session: page.session,
        ...plan,
        nextPriceMinor: offer.nextPriceMinor,
        discountedInvoices: offer.discountedInvoices,
      },
      reviewedAt: now,
    },
  };
}

export async function submitCursorRetention({
  browser, expectedTarget, approval, journalDir, now = Date.now(),
}) {
  if (!validApproval(approval, "accept-retention", now)) {
    return blocked("A current, explicit decision to accept this retention offer is required.");
  }

  const current = await previewCursorRetention(browser, expectedTarget, now);
  if (current.status !== "ready") return current;
  const { terms } = current.approval;
  if (hash(terms) !== hash(approval.terms)) return blocked("The retention offer changed after review.");

  const unresolved = {
    status: "unverified",
    reason: "The discount could not be verified. Check the next invoice before taking another action.",
  };
  try {
    if (!await claim(journalDir, terms, now)) return unresolved;
  } catch {
    return blocked("The attempt could not be recorded. No offer was redeemed.");
  }

  try {
    await browser.redeem(terms);
  } catch {
    // An interrupted response is not a reason to redeem the offer again.
  }

  const { page } = await readTarget(browser, expectedTarget);
  const confirmed = page && monthlyPlan(page);
  if (!confirmed || page.nextPriceMinor !== terms.nextPriceMinor
    || !Object.entries(confirmed).every(([key, value]) => terms[key] === value)) {
    return unresolved;
  }
  return { status: "retained", ...confirmed, nextPriceMinor: page.nextPriceMinor };
}
