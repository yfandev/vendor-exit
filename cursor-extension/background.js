import { stripePortal } from "./portal.js";

const APP_ORIGIN = "https://ve.freebuff.site";
const CURSOR_BILLING = "https://cursor.com/dashboard/billing";
const STRIPE_ORIGIN = "https://billing.stripe.com";
const REVIEW_LIFETIME = 10 * 60 * 1000;

const blocked = (message) => ({ status: "blocked", message });
const unknown = () => ({
  status: "unverified",
  message: "The billing result is unverified. Check the original Stripe plan details before starting another change.",
});

function originOf(value) {
  try {
    return new URL(value).origin;
  } catch {
    return "";
  }
}

function appSender(sender) {
  if (!Number.isInteger(sender?.tab?.id) || !Number.isInteger(sender.tab.windowId)
    || (sender.frameId !== undefined && sender.frameId !== 0)
    || originOf(sender.url) !== APP_ORIGIN
    || (sender.origin && sender.origin !== APP_ORIGIN)) return false;
  return ["/agent", "/agent.html"].includes(new URL(sender.url).pathname);
}

async function readVendorAccess(origin, path) {
  if (location.origin !== origin || location.pathname !== path) return null;

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 5_000);
  try {
    const response = await fetch(origin + "/api/vendors/cursor", {
      credentials: "same-origin",
      cache: "no-store",
      redirect: "error",
      signal: controller.signal,
    });
    if (!response.ok) return null;
    const { enabled, owner } = await response.json();
    return { enabled, owner };
  } finally {
    clearTimeout(timeout);
  }
}

async function claimKey(job) {
  const key = JSON.stringify([job.account, job.review.subscription, job.review.effectiveDate]);
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(key));
  return "attempt:" + Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, "0")).join("");
}

function reviewResult(review) {
  return {
    status: "review",
    reviewId: review.id,
    plan: review.plan,
    effectiveDate: review.effectiveDate,
    offer: review.offer,
  };
}

export function createCursorCompanion(api) {
  const requests = new Set();
  const writes = new Set();

  async function accessFor(sender) {
    try {
      const [frame] = await api.scripting.executeScript({
        target: { tabId: sender.tab.id, frameIds: [0] },
        world: "ISOLATED",
        func: readVendorAccess,
        args: [APP_ORIGIN, new URL(sender.url).pathname],
      });
      const access = frame?.result;
      return typeof access?.enabled === "boolean" && typeof access.owner === "string" && access.owner.trim()
        ? access : null;
    } catch {
      return null;
    }
  }

  async function portal(tabId, account, action = "inspect", fingerprint = null) {
    try {
      const [frame] = await api.scripting.executeScript({
        target: { tabId },
        func: stripePortal,
        args: [account, action, fingerprint],
      });
      return frame?.result ?? blocked("The Stripe billing page could not be read.");
    } catch {
      return blocked("The linked billing tab is unavailable. Reopen the plan in the same Stripe tab.");
    }
  }

  async function billingTab(job) {
    const tabs = await api.tabs.query({ windowId: job.windowId, url: "https://billing.stripe.com/*" });
    const matches = tabs.filter((t) => originOf(t.url) === STRIPE_ORIGIN &&
      (job.stripeTabId ? t.id === job.stripeTabId : t.id === job.openedTabId || t.openerTabId === job.openedTabId));
    return matches.length === 1 ? matches[0] : null;
  }

  async function apply(key, job, request, sender) {
    if (job.attempt) return unknown();
    const { review } = job;
    if (!review || request.reviewId !== review.id || Date.now() > review.expiresAt
      || !["redeem", "cancel"].includes(request.decision)
      || (request.decision === "redeem" && !review.offer)) {
      return blocked("Review the current billing terms before approving this action.");
    }
    const tab = await billingTab(job);
    if (!tab) return blocked("The Stripe tab used for approval is unavailable.");
    const current = await portal(tab.id, job.account);
    if (current.status !== "review" || current.fingerprint !== review.fingerprint
      || current.subscription !== review.subscription) {
      return blocked("The billing account, subscription or terms changed. Review the current page.");
    }

    const claim = await claimKey(job);
    if (writes.has(claim)) return unknown();
    writes.add(claim);
    try {
      const previous = (await api.storage.local.get(claim))[claim];
      if (previous && (previous.result !== "retained" || request.decision !== "cancel")) return unknown();

      const access = await accessFor(sender);
      if (!access?.enabled || access.owner !== job.owner) {
        return blocked("Cursor access changed. Check your vendor allowlist and sign-in before trying again.");
      }

      // A browser disconnect after a click leaves this claim intact. A later
      // cancellation is allowed only after a prior discount was verified.
      await api.storage.local.set({ [claim]: { decision: request.decision, attemptedAt: Date.now() } });
      job.attempt = { claim, decision: request.decision };
      await api.storage.session.set({ [key]: job });
      const action = await portal(tab.id, job.account, request.decision, review.fingerprint);
      if (action.status !== "submitted") return unknown();
      return { status: "submitted", message: "Request sent to Stripe. Check the plan details to verify the result." };
    } finally {
      writes.delete(claim);
    }
  }

  async function status(key, job) {
    if (job.receipt) return job.receipt;
    if (!job.attempt) return blocked("There is no submitted Cursor change to verify.");
    const tab = await billingTab(job);
    if (!tab) return unknown();
    const observed = await portal(tab.id, job.account, "verify");
    const { review, attempt } = job;
    if (observed.subscription !== review.subscription || observed.plan !== review.plan
      || observed.effectiveDate !== review.effectiveDate) return unknown();

    if (attempt.decision === "redeem") {
      if (observed.status !== "retained" || observed.offer?.nextPrice !== review.offer.nextPrice) return unknown();
    } else if (observed.status !== "cancelled") return unknown();

    job.receipt = {
      status: observed.status,
      plan: review.plan,
      effectiveDate: review.effectiveDate,
      ...(observed.status === "retained" ? { offer: review.offer } : {}),
    };
    await api.storage.local.set({ [attempt.claim]: { decision: attempt.decision, result: observed.status } });
    await api.storage.session.set({ [key]: job });
    return job.receipt;
  }

  return async function handle(request, sender) {
    if (request?.type !== "vendor-exit-cursor" || !appSender(sender)) {
      return blocked("Use the companion from the signed-in Vendor Exit page.");
    }
    const key = "cursor:" + sender.tab.id;
    if (requests.has(key)) return blocked("A Cursor billing check is in progress.");
    requests.add(key);
    try {
      const access = await accessFor(sender);
      if (!access) return blocked("Cursor access could not be verified. Check that you are signed in to Vendor Exit.");
      if (!access.enabled && request.action !== "status") {
        return blocked("Allow Cursor in your vendor allowlist before using it.");
      }
      const job = (await api.storage.session.get(key))[key];
      if (request.action === "open") {
        if (job?.attempt && !job.receipt) return unknown();
        const account = typeof request.account === "string" ? request.account.trim().toLowerCase() : "";
        if (account.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(account)) {
          return blocked("Enter the email address shown in your Cursor billing account.");
        }
        const opened = await api.tabs.create({
          url: CURSOR_BILLING, windowId: sender.tab.windowId, openerTabId: sender.tab.id,
        });
        await api.storage.session.set({
          [key]: { account, owner: access.owner, openedTabId: opened.id, windowId: sender.tab.windowId },
        });
        return { status: "opened" };
      }
      if (!job || job.owner !== access.owner || job.windowId !== sender.tab.windowId) {
        return blocked("Open Cursor Billing from this signed-in agent page first.");
      }
      if (request.action === "apply") return await apply(key, job, request, sender);
      if (request.action === "status") return await status(key, job);
      if (request.action !== "review") return blocked("Unknown Cursor billing action.");
      if (job.attempt) return job.receipt ?? unknown();

      const tab = await billingTab(job);
      if (!tab) return blocked("Use the Cursor tab opened here to reach a single Stripe billing portal.");
      const found = await portal(tab.id, job.account);
      if (found.status !== "review") {
        return blocked(found.message || "Open the Cursor Pro Plus cancellation review in Stripe.");
      }
      if (typeof found.fingerprint !== "string" || !found.fingerprint
        || typeof found.subscription !== "string" || !found.subscription
        || !found.plan || !found.effectiveDate) return blocked("The billing review is incomplete.");
      job.stripeTabId = tab.id;
      job.review = {
        id: crypto.randomUUID(),
        expiresAt: Date.now() + REVIEW_LIFETIME,
        fingerprint: found.fingerprint,
        subscription: found.subscription,
        plan: found.plan,
        effectiveDate: found.effectiveDate,
        offer: found.offer,
      };
      await api.storage.session.set({ [key]: job });
      return reviewResult(job.review);
    } catch {
      return request.action === "apply" || request.action === "status"
        ? unknown()
        : blocked("The cursor billing review could not be opened. Recheck the linked tab.");
    } finally {
      requests.delete(key);
    }
  };
}

if (globalThis.chrome?.runtime?.onMessageExternal) {
  const handle = createCursorCompanion(chrome);
  chrome.runtime.onMessageExternal.addListener((request, sender, respond) => {
    void handle(request, sender).then(respond);
    return true;
  });
}
