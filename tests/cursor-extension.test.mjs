import assert from "node:assert/strict";
import { test } from "node:test";

import { createCursorCompanion } from "../cursor-extension/background.js";

const BILLING = "https://cursor.com/dashboard/billing";
const PORTAL = "https://billing.stripe.com/p/session/subscriptions/sub_fixture";
const ACCOUNT = "owner@example.test";
const sender = {
  url: "https://ve.freebuff.site/agent",
  origin: "https://ve.freebuff.site",
  frameId: 0,
  tab: { id: 1, windowId: 2 },
};
const review = {
  status: "review",
  fingerprint: "initial-terms",
  subscription: "sub_fixture",
  plan: "Cursor Pro Plus",
  effectiveDate: "2026-12-18",
  offer: {
    nextPrice: "$31.88",
    regularPrice: "$63.75/month",
    detail: "50% off your next invoice",
  },
};

function storageArea() {
  const values = new Map();
  return {
    async get(key) {
      return values.has(key) ? { [key]: structuredClone(values.get(key)) } : {};
    },
    async set(entries) {
      for (const [key, value] of Object.entries(entries)) {
        values.set(key, structuredClone(value));
      }
    },
    async remove(key) {
      values.delete(key);
    },
  };
}

function fixture() {
  const tabs = new Map();
  const created = [];
  const calls = [];
  const snapshots = new Map();
  let nextTab = 10;
  let mutate = async () => ({ status: "submitted" });
  let access = { enabled: true, owner: "github:42" };
  let onInspect = () => {};

  const chromeApi = {
    storage: { session: storageArea(), local: storageArea() },
    tabs: {
      async create(options) {
        const tab = { ...options, id: nextTab++ };
        tabs.set(tab.id, tab);
        created.push(tab);
        return structuredClone(tab);
      },
      async query({ windowId, url }) {
        assert.equal(url, "https://billing.stripe.com/*");
        return [...tabs.values()].filter((tab) =>
          tab.windowId === windowId && tab.url.startsWith("https://billing.stripe.com/"),
        );
      },
      async get(id) {
        if (!tabs.has(id)) throw new Error("tab closed");
        return structuredClone(tabs.get(id));
      },
    },
    scripting: {
      async executeScript({ target, args, world }) {
        if (world === "ISOLATED") {
          assert.deepEqual(target.frameIds, [0]);
          assert.deepEqual(args, ["https://ve.freebuff.site", "/agent"]);
          if (access instanceof Error) throw access;
          return [{ result: structuredClone(access) }];
        }
        const tab = tabs.get(target.tabId);
        assert.ok(tab?.url.startsWith("https://billing.stripe.com/"));
        const [account, action = "inspect", approvedFingerprint] = args;
        assert.equal(account, ACCOUNT);
        calls.push({ id: tab.id, action, approvedFingerprint });
        if (action === "inspect") onInspect();
        const result = ["redeem", "cancel"].includes(action)
          ? await mutate(tab.id, action, approvedFingerprint)
          : snapshots.get(tab.id);
        return [{ result: structuredClone(result) }];
      },
    },
  };

  const companion = createCursorCompanion(chromeApi);
  const send = (action, fields = {}, source = sender) =>
    companion({ type: "vendor-exit-cursor", action, ...fields }, source);
  const mutations = () => calls.filter(({ action }) => action === "redeem" || action === "cancel");

  async function open(source = sender) {
    const response = await send("open", { account: ACCOUNT }, source);
    assert.equal(response.status, "opened");
    const tab = created.at(-1);
    assert.equal(tab.url, BILLING);
    assert.equal(tab.openerTabId, source.tab.id);
    assert.equal(tab.windowId, source.tab.windowId);
    return tab;
  }

  function addStripe(opener, id = nextTab++) {
    const tab = {
      id,
      url: PORTAL,
      windowId: sender.tab.windowId,
      openerTabId: opener,
    };
    tabs.set(id, tab);
    snapshots.set(id, review);
    return tab;
  }

  async function reviewLinked(source = sender) {
    const billing = await open(source);
    const portal = addStripe(billing.id);
    const response = await send("review", {}, source);
    assert.equal(response.status, "review");
    assert.ok(response.reviewId);
    return { portal, response };
  }

  return {
    chromeApi,
    send,
    open,
    addStripe,
    reviewLinked,
    tabs,
    snapshots,
    calls,
    mutations,
    onMutation(handler) { mutate = handler; },
    onInspect(handler) { onInspect = handler; },
    setAccess(value) { access = value; },
  };
}

test("only the top-level production agent page can open a billing flow", async () => {
  const f = fixture();
  for (const source of [
    { ...sender, origin: "https://wrong.example", url: "https://wrong.example/agent" },
    { ...sender, url: "https://ve.freebuff.site.evil.test/agent" },
    { ...sender, url: "https://ve.freebuff.site/unrelated" },
    { ...sender, frameId: 17 },
  ]) {
    const opened = await f.send("open", { account: ACCOUNT }, source);
    assert.equal(opened.status, "blocked");
    assert.equal(f.tabs.size, 0);
  }

  await f.open();
  assert.equal(f.tabs.size, 1);
});

test("a missing or disabled vendor permission never opens a billing tab", async () => {
  const f = fixture();
  for (const access of [
    { enabled: false, owner: "github:42" },
    { enabled: true, owner: "" },
    { enabled: "true", owner: "github:42" },
    new Error("Vendor Exit not reachable"),
  ]) {
    f.setAccess(access);
    const opened = await f.send("open", { account: ACCOUNT });
    assert.equal(opened.status, "blocked");
    assert.equal(f.tabs.size, 0);
  }
});

test("revocation during a fresh Stripe review blocks the click and leaves no attempt", async () => {
  const f = fixture();
  const { response } = await f.reviewLinked();
  f.onInspect(() => f.setAccess({ enabled: false, owner: "github:42" }));

  const outcome = await f.send("apply", { reviewId: response.reviewId, decision: "cancel" });
  assert.equal(outcome.status, "blocked");
  assert.match(outcome.message, /allowlist/i);
  assert.equal(f.mutations().length, 0);
  const { "cursor:1": job } = await f.chromeApi.storage.session.get("cursor:1");
  assert.equal(job.attempt, undefined);

  const callCount = f.calls.length;
  assert.equal((await f.send("review")).status, "blocked");
  assert.equal(f.calls.length, callCount);
});

test("a different signed-in owner cannot use the previous owner's billing tab or readback", async () => {
  const f = fixture();
  const { response } = await f.reviewLinked();
  f.setAccess({ enabled: true, owner: "github:314" });

  const callCount = f.calls.length;
  assert.equal((await f.send("review")).status, "blocked");
  assert.equal((await f.send("status")).status, "blocked");
  assert.equal((await f.send("apply", { reviewId: response.reviewId, decision: "cancel" })).status, "blocked");
  assert.equal(f.calls.length, callCount);
});

test("the agent reviews only a Stripe tab reached from its own Cursor billing tab", async () => {
  const f = fixture();
  const billing = await f.open();
  f.addStripe(987);
  assert.equal((await f.send("review")).status, "blocked");
  assert.equal(f.calls.length, 0);

  const portal = f.addStripe(billing.id);
  const returned = await f.send("review");
  assert.equal(returned.status, "review");
  assert.equal(returned.plan, review.plan);
  assert.deepEqual(returned.offer, review.offer);
  assert.equal(f.calls.at(-1).id, portal.id);
  const exposed = JSON.stringify(returned);
  for (const secret of [ACCOUNT, PORTAL, review.subscription, review.fingerprint]) {
    assert.equal(exposed.includes(secret), false);
  }
});

test("a second app tab cannot apply the first tab's approval", async () => {
  const f = fixture();
  const { response: original } = await f.reviewLinked();
  const other = { ...sender, tab: { ...sender.tab, id: 2 } };
  await f.reviewLinked(other);

  const outcome = await f.send("apply", {
    reviewId: original.reviewId,
    decision: "redeem",
  }, other);
  assert.equal(outcome.status, "blocked");
  assert.equal(f.mutations().length, 0);
});

test("a change to the observed offer invalidates the approval before any click", async () => {
  const f = fixture();
  const { portal, response } = await f.reviewLinked();
  f.snapshots.set(portal.id, {
    ...review,
    fingerprint: "different-terms",
    offer: { ...review.offer, nextPrice: "$45.00" },
  });
  const outcome = await f.send("apply", {
    reviewId: response.reviewId,
    decision: "redeem",
  });
  assert.equal(outcome.status, "blocked");
  assert.equal(f.mutations().length, 0);
});

test("only one of two concurrent approvals can submit for the subscription", async () => {
  const f = fixture();
  const { response } = await f.reviewLinked();
  const other = { ...sender, tab: { ...sender.tab, id: 2 } };
  const { response: second } = await f.reviewLinked(other);

  const results = await Promise.all([
    f.send("apply", { reviewId: response.reviewId, decision: "redeem" }),
    f.send("apply", { reviewId: second.reviewId, decision: "cancel" }, other),
  ]);
  assert.equal(f.mutations().length, 1);
  assert.equal(results.filter((item) => item.status === "submitted").length, 1);
  assert.equal(f.mutations()[0].approvedFingerprint, review.fingerprint);
});

test("a failed click response never triggers another click after the extension restarts", async () => {
  const f = fixture();
  const { response } = await f.reviewLinked();
  f.onMutation(async () => { throw new Error("connection lost after click"); });
  const apply = {
    type: "vendor-exit-cursor",
    action: "apply",
    reviewId: response.reviewId,
    decision: "redeem",
  };
  const first = await f.send("apply", apply);
  assert.ok(["blocked", "unverified"].includes(first.status));

  const replacement = createCursorCompanion(f.chromeApi);
  const retried = await replacement(apply, sender);
  assert.notEqual(retried.status, "submitted");
  assert.equal(f.mutations().length, 1);
});

test("success comes only from matching independent billing readback", async () => {
  const f = fixture();
  const { portal, response } = await f.reviewLinked();
  const submitted = await f.send("apply", {
    reviewId: response.reviewId,
    decision: "redeem",
  });
  assert.equal(submitted.status, "submitted");

  const receipt = { ...review, status: "retained" };
  for (const difference of [
    { subscription: "sub_another" },
    { effectiveDate: "2027-01-18" },
    { offer: { ...review.offer, nextPrice: "$45.00" } },
  ]) {
    f.snapshots.set(portal.id, { ...receipt, ...difference });
    const outcome = await f.send("status", { reviewId: response.reviewId });
    assert.notEqual(outcome.status, "retained");
  }

  f.snapshots.set(portal.id, receipt);
  const outcome = await f.send("status", { reviewId: response.reviewId });
  assert.equal(outcome.status, "retained");
  assert.equal(outcome.offer.nextPrice, review.offer.nextPrice);
  assert.equal(f.mutations().length, 1);
});

test("a review without an offer permits only an explicit cancellation", async () => {
  const f = fixture();
  const billing = await f.open();
  const portal = f.addStripe(billing.id);
  f.snapshots.set(portal.id, { ...review, fingerprint: "no-offer", offer: null });
  const result = await f.send("review");
  assert.equal(result.status, "review");
  assert.equal(result.offer, null);

  for (const decision of ["redeem", undefined, "yes"]) {
    const denied = await f.send("apply", { reviewId: result.reviewId, decision });
    assert.equal(denied.status, "blocked");
  }
  assert.equal(f.mutations().length, 0);

  const submitted = await f.send("apply", { reviewId: result.reviewId, decision: "cancel" });
  assert.equal(submitted.status, "submitted");
  assert.deepEqual(f.mutations(), [{
    id: portal.id,
    action: "cancel",
    approvedFingerprint: "no-offer",
  }]);
});

test("a verified redemption permits a separately reviewed cancellation for the same subscription", async () => {
  const f = fixture();
  const { portal, response } = await f.reviewLinked();
  const first = await f.send("apply", { reviewId: response.reviewId, decision: "redeem" });
  assert.equal(first.status, "submitted");
  f.snapshots.set(portal.id, { ...review, status: "retained" });
  assert.equal((await f.send("status")).status, "retained");

  const billing = await f.open();
  f.tabs.delete(portal.id);
  const next = f.addStripe(billing.id);
  f.snapshots.set(next.id, {
    ...review,
    offer: null,
    fingerprint: "cancellation-after-redemption",
  });
  const later = await f.send("review");
  assert.equal(later.status, "review");
  const second = await f.send("apply", { reviewId: later.reviewId, decision: "cancel" });
  assert.equal(second.status, "submitted");

  const retried = await f.send("apply", { reviewId: later.reviewId, decision: "cancel" });
  assert.notEqual(retried.status, "submitted");
  assert.deepEqual(f.mutations().map(({ action }) => action), ["redeem", "cancel"]);
});
