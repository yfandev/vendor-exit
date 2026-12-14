import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";

import {
  previewCursorCancellation,
  previewCursorRetention,
  submitCursorCancellation,
  submitCursorRetention,
} from "../runner/cursor-cancel.mjs";

const now = Date.parse("2026-12-13T18:00:00Z");
const expectedTarget = {
  account: "owner@example.test",
  subscription: "sub_fixture",
  session: "session_fixture",
};
const before = {
  ...expectedTarget,
  origin: "https://cursor.com",
  plan: "Cursor Pro",
  price: "$20.00 per month",
  renewalDate: "2027-01-13",
  cancellationDate: null,
  state: "renewing",
  pendingDowngrade: false,
  offer: false,
};

async function makeJournal(t) {
  const journalDir = await mkdtemp(join(tmpdir(), "vendor-exit-cursor-test-"));
  t.after(() => rm(journalDir, { recursive: true, force: true }));
  return journalDir;
}

async function approve(browser) {
  const preview = await previewCursorCancellation(browser, expectedTarget, now);
  assert.equal(preview.status, "ready");
  assert.ok(preview.approval);
  return { ...preview.approval, decision: "cancel-renewal" };
}

test("preview rejects a different account, session, subscription or untrusted origin", async (t) => {
  for (const changed of [
    { account: "other@example.test" },
    { session: "different_session" },
    { subscription: "sub_other" },
    { origin: "https://cursor.com.example.test" },
  ]) {
    await t.test(JSON.stringify(changed), async () => {
      const browser = { read: async () => ({ ...before, ...changed }) };
      const preview = await previewCursorCancellation(browser, expectedTarget, now);
      assert.equal(preview.status, "blocked");
      assert.equal(preview.approval, undefined);
    });
  }
});

test("preview blocks a pending downgrade and a retention offer", async () => {
  for (const changed of [{ pendingDowngrade: true }, { offer: true }]) {
    const browser = { read: async () => ({ ...before, ...changed }) };
    const preview = await previewCursorCancellation(browser, expectedTarget, now);
    assert.equal(preview.status, "blocked");
    assert.equal(preview.approval, undefined);
  }
});

test("submission needs a current, explicit owner decision", async (t) => {
  const journalDir = await makeJournal(t);
  const browser = {
    read: async () => before,
    submit: async () => assert.fail("missing or stale approval reached the cancellation click"),
  };
  const approval = await approve(browser);
  for (const changed of [
    { decision: undefined },
    { reviewedAt: now - 10 * 60 * 1000 - 1 },
    { reviewedAt: now + 1 },
  ]) {
    const result = await submitCursorCancellation({
      browser, expectedTarget, approval: { ...approval, ...changed }, journalDir, now,
    });
    assert.equal(result.status, "blocked");
  }
});

test("submit rechecks approved terms and refuses before clicking when they change", async (t) => {
  for (const changed of [
    { price: "$60.00 per month" },
    { renewalDate: "2027-02-13" },
    { origin: "https://billing.stripe.com" },
    { session: "different_session" },
  ]) {
    await t.test(JSON.stringify(changed), async (testContext) => {
      let current = before;
      const browser = {
        read: async () => current,
        submit: async () => assert.fail("stale approval reached the cancellation click"),
      };
      const approval = await approve(browser);
      current = { ...before, ...changed };
      const result = await submitCursorCancellation({
        browser, expectedTarget, approval, journalDir: await makeJournal(testContext), now,
      });
      assert.equal(result.status, "blocked");
    });
  }
});

test("a successful submission is read back from the billing page on the approved date", async (t) => {
  let submitted = 0;
  const browser = {
    read: async () => submitted
      ? {
          ...before,
          origin: "https://billing.stripe.com",
          state: "cancel_scheduled",
          cancellationDate: before.renewalDate,
        }
      : { ...before, account: "OWNER@example.test" },
    submit: async () => { submitted += 1; },
  };
  const approval = await approve(browser);
  const result = await submitCursorCancellation({
    browser, expectedTarget, approval, journalDir: await makeJournal(t), now,
  });
  assert.equal(result.status, "scheduled");
  assert.equal(submitted, 1);
});

test("concurrent approvals across distinct browser adapters share one persistent claim", { timeout: 5000 }, async (t) => {
  const journalDir = await makeJournal(t);
  const approval = await approve({ read: async () => before });
  let readyReads = 0;
  let submitted = 0;
  const { promise: bothReady, resolve: release } = Promise.withResolvers();

  const makeBrowser = () => {
    let firstRead = true;
    return {
      async read() {
        if (firstRead) {
          firstRead = false;
          readyReads += 1;
          if (readyReads === 2) release();
          await bothReady;
          return before;
        }
        return {
          ...before,
          state: "cancel_scheduled",
          cancellationDate: before.renewalDate,
        };
      },
      async submit() {
        submitted += 1;
      },
    };
  };

  const attempts = await Promise.all([makeBrowser(), makeBrowser()].map((browser) =>
    submitCursorCancellation({ browser, expectedTarget, approval, journalDir, now }),
  ));
  assert.equal(submitted, 1);
  assert.ok(attempts.some((attempt) => attempt.status === "scheduled"));
});

test("an ambiguous click retains the claim and cannot be submitted again", async (t) => {
  const journalDir = await makeJournal(t);
  let submitted = 0;
  const browser = {
    read: async () => before,
    async submit() {
      submitted += 1;
      throw new Error("timed out after sending the click");
    },
  };

  const approval = await approve(browser);
  const first = await submitCursorCancellation({
    browser, expectedTarget, approval, journalDir, now,
  });
  assert.equal(first.status, "unverified");
  const second = await submitCursorCancellation({
    browser: { ...browser }, expectedTarget, approval, journalDir, now,
  });
  assert.ok(["blocked", "unverified"].includes(second.status));
  assert.equal(submitted, 1);
});

test("a scheduled status with the wrong effective date does not verify cancellation", async (t) => {
  let submitted = false;
  const browser = {
    read: async () => submitted
      ? { ...before, state: "cancel_scheduled", cancellationDate: "2027-02-13" }
      : before,
    submit: async () => { submitted = true; },
  };
  const approval = await approve(browser);
  const result = await submitCursorCancellation({
    browser, expectedTarget, approval, journalDir: await makeJournal(t), now,
  });
  assert.equal(result.status, "unverified");
  assert.equal(submitted, true);
});

const offer = {
  nextPriceMinor: 3188,
  afterPriceMinor: 6375,
  discountedInvoices: 1,
  samePlan: true,
};
const beforeRetention = {
  ...before,
  price: "$63.75 per month",
  interval: "month",
  currency: "USD",
  regularPriceMinor: 6375,
  offer: true,
  retention: offer,
};

async function approveRetention(browser) {
  const preview = await previewCursorRetention(browser, expectedTarget, now);
  assert.equal(preview.status, "ready");
  assert.ok(preview.approval);
  return { ...preview.approval, decision: "accept-retention" };
}

test("retention verifies a lower next invoice with the same plan and regular price", async (t) => {
  const journalDir = await makeJournal(t);
  let redeemed = 0;
  const browser = {
    read: async () => redeemed
      ? { ...beforeRetention, offer: false, retention: null, nextPriceMinor: 3188 }
      : beforeRetention,
    redeem: async () => { redeemed += 1; },
  };
  const approval = await approveRetention(browser);
  const result = await submitCursorRetention({ browser, expectedTarget, approval, journalDir, now });
  assert.equal(result.status, "retained");
  assert.equal(redeemed, 1);
});

test("retention preview requires a one-invoice discount and complete same-plan billing facts", async (t) => {
  for (const [name, changes] of [
    ["two discounted invoices", { retention: { ...offer, discountedInvoices: 2 } }],
    ["different plan", { retention: { ...offer, samePlan: false } }],
    ["higher price after the discount", { retention: { ...offer, afterPriceMinor: 6500 } }],
    ["no savings", { retention: { ...offer, nextPriceMinor: 6375 } }],
    ["missing discounted price", { retention: { ...offer, nextPriceMinor: undefined } }],
    ["missing regular amount", { regularPriceMinor: undefined }],
    ["missing currency", { currency: undefined }],
    ["missing renewal date", { renewalDate: undefined }],
    ["missing billing interval", { interval: undefined }],
  ]) {
    await t.test(name, async () => {
      const browser = { read: async () => ({ ...beforeRetention, ...changes }) };
      const result = await previewCursorRetention(browser, expectedTarget, now);
      assert.equal(result.status, "blocked");
      assert.equal(result.approval, undefined);
    });
  }
});

test("retention refuses before clicking when the approved billing or offer terms change", async (t) => {
  for (const [name, changes] of [
    ["discounted price changes", { retention: { ...offer, nextPriceMinor: 4000 } }],
    ["regular price changes", { regularPriceMinor: 6500, retention: { ...offer, afterPriceMinor: 6500 } }],
    ["plan changes", { plan: "Cursor Ultra" }],
    ["billing switches to annual", { interval: "year" }],
    ["offer expands to two invoices", { retention: { ...offer, discountedInvoices: 2 } }],
    ["offer disappears", { offer: false, retention: null }],
  ]) {
    await t.test(name, async (testContext) => {
      const journalDir = await makeJournal(testContext);
      let current = beforeRetention;
      let redeemed = 0;
      const browser = {
        read: async () => current,
        redeem: async () => { redeemed += 1; },
      };
      const approval = await approveRetention(browser);
      current = { ...beforeRetention, ...changes };
      const result = await submitCursorRetention({ browser, expectedTarget, approval, journalDir, now });
      assert.equal(result.status, "blocked");
      assert.equal(redeemed, 0);
    });
  }
});

test("a discount message without matching billing readback cannot verify retention", async (t) => {
  for (const [name, changes] of [
    ["different next invoice", { nextPriceMinor: 4000 }],
    ["annual readback", { interval: "year" }],
    ["different renewal date", { renewalDate: "2027-02-13" }],
    ["different currency", { currency: "EUR" }],
    ["different regular price", { regularPriceMinor: 6500 }],
  ]) {
    await t.test(name, async (testContext) => {
      const journalDir = await makeJournal(testContext);
      let redeemed = false;
      const browser = {
        read: async () => redeemed
          ? {
              ...beforeRetention, offer: false, retention: null, nextPriceMinor: 3188, ...changes,
            }
          : beforeRetention,
        async redeem() {
          redeemed = true;
          return { status: "retained" };
        },
      };
      const approval = await approveRetention(browser);
      const result = await submitCursorRetention({ browser, expectedTarget, approval, journalDir, now });
      assert.equal(result.status, "unverified");
      assert.equal(redeemed, true);
    });
  }
});

test("a timed-out redemption is never clicked twice", async (t) => {
  const journalDir = await makeJournal(t);
  let redeemed = 0;
  const browser = {
    read: async () => beforeRetention,
    async redeem() {
      redeemed += 1;
      throw new Error("timed out after sending the click");
    },
  };
  const approval = await approveRetention(browser);
  const first = await submitCursorRetention({ browser, expectedTarget, approval, journalDir, now });
  assert.equal(first.status, "unverified");
  const retry = await submitCursorRetention({
    browser: { ...browser }, expectedTarget, approval, journalDir, now,
  });
  assert.ok(["blocked", "unverified"].includes(retry.status));
  assert.equal(redeemed, 1);
});

test("an uncertain redemption blocks cancellation of the same subscription in the same journal", async (t) => {
  const journalDir = await makeJournal(t);
  const retentionBrowser = {
    read: async () => beforeRetention,
    async redeem() {
      throw new Error("response lost");
    },
  };
  const retentionApproval = await approveRetention(retentionBrowser);
  const retention = await submitCursorRetention({
    browser: retentionBrowser, expectedTarget, approval: retentionApproval, journalDir, now,
  });
  assert.equal(retention.status, "unverified");

  let cancelled = 0;
  const cancellationBrowser = {
    read: async () => ({ ...beforeRetention, offer: false, retention: null }),
    submit: async () => { cancelled += 1; },
  };
  const cancellationApproval = await approve(cancellationBrowser);
  const cancellation = await submitCursorCancellation({
    browser: cancellationBrowser, expectedTarget, approval: cancellationApproval, journalDir, now,
  });
  assert.ok(["blocked", "unverified"].includes(cancellation.status));
  assert.equal(cancelled, 0);
});
