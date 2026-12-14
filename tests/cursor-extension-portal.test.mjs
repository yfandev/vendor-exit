import assert from "node:assert/strict";
import { test } from "node:test";
import { runInNewContext } from "node:vm";

import { stripePortal } from "../cursor-extension/portal.js";

const email = "owner@example.test";
const origin = "https://billing.stripe.com";
const path = "/p/session/subscriptions/sub_X8Y9/changes/review?session_token=fixture-secret";
const review = [
  "Review your changes",
  "Cursor Pro Plus",
  "Your plan stays active until December 18, 2026.",
  "SPECIAL OFFER",
  "50% off your next invoice",
  "$31.88 for your next charge, then $63.75/month",
];
const activeDiscount = [
  "Cursor Pro Plus",
  "$31.88 due Dec 18, 2026",
  "Active discounts",
  "Loyalty discount 50",
];

function element(innerText, options = {}) {
  return {
    innerText,
    getClientRects: () => options.hidden ? [] : [{}],
    closest: () => options.ariaHidden ? {} : null,
    querySelectorAll: (selector) => selector === '[aria-hidden="true"]' && options.hiddenCopy
      ? [element(options.hiddenCopy)]
      : [],
    getAttribute: (name) => {
      if (name === "aria-label") return options.ariaLabel ?? null;
      if (name === "aria-disabled" && options.ariaDisabled) return "true";
      return null;
    },
    ...options,
  };
}

// Test the serialized function, which cannot see its module or test helpers
// when Chrome injects it into the billing tab.
function fixture({
  pageOrigin = origin,
  pagePath = path,
  billingAccount = email,
  merchantUrl = "https://www.cursor.com/dashboard/billing",
  merchantLabel = "Return to Cursor",
  merchantText = "Back",
  lines = review,
  controls = ["Redeem offer", "Cancel plan"],
  links = [],
} = {}) {
  const clicks = [];
  function actionElements(actions) {
    return actions.map((action) => {
      const options = typeof action === "string" ? { label: action } : action;
      return element(options.text ?? options.label, { ...options, click: () => clicks.push(options.label) });
    });
  }
  const buttons = actionElements(controls);
  const anchors = actionElements(links);
  const main = element(lines.join("\n"), {
    querySelectorAll: (selector) => selector === "a[href]" ? anchors : buttons,
  });
  const aside = element(billingAccount);
  const link = element(merchantText, { href: merchantUrl, ariaLabel: merchantLabel });
  const nodes = { main: [main], aside: [aside], "a[href]": [link] };
  return {
    clicks,
    run(action, fingerprint = null) {
      const result = runInNewContext(
        "(" + stripePortal.toString() + ")(account, action, fingerprint)",
        {
          account: email,
          action,
          fingerprint,
          URL,
          location: { href: pageOrigin + pagePath },
          document: { querySelectorAll: (selector) => nodes[selector] ?? [] },
          getComputedStyle: () => ({ visibility: "visible", display: "block" }),
        },
      );
      return JSON.parse(JSON.stringify(result));
    },
  };
}

test("review is read-only and returns scoped approval terms without account or portal URL", () => {
  const portal = fixture({ billingAccount: email.toUpperCase() });
  const result = portal.run("inspect");
  assert.equal(result.status, "review");
  assert.equal(result.plan, "Cursor Pro Plus");
  assert.equal(result.subscription, "sub_X8Y9");
  assert.equal(result.effectiveDate, "2026-12-18");
  assert.deepEqual(result.offer, {
    nextPrice: "$31.88",
    regularPrice: "$63.75/month",
    detail: "50% off your next invoice",
  });
  assert.ok(!JSON.stringify(result).includes(email));
  assert.ok(!JSON.stringify(result).includes("fixture-secret"));
  assert.deepEqual(portal.clicks, []);
});

test("untrusted origin, merchant, wrong account and ambiguous account are blocked", () => {
  for (const options of [
    { pageOrigin: "https://billing.stripe.com.example.test" },
    { merchantUrl: "https://cursor.com.example.test/dashboard/billing" },
    { merchantUrl: "https://cursor.sh.example.test/dashboard/billing" },
    { merchantUrl: "https://" },
    { billingAccount: "other@example.test" },
    { billingAccount: email + "\nother@example.test" },
  ]) {
    const portal = fixture(options);
    assert.equal(portal.run("inspect").status, "blocked");
    assert.equal(portal.run("cancel", "not-a-fingerprint").status, "blocked");
    assert.deepEqual(portal.clicks, []);
  }
});

test("matching approval clicks only the uniquely selected control", () => {
  for (const [action, label] of [["redeem", "Redeem offer"], ["cancel", "Cancel plan"]]) {
    const portal = fixture();
    const approval = portal.run("inspect");
    assert.equal(portal.run(action).status, "blocked");
    assert.equal(portal.run(action, approval.fingerprint).status, "submitted");
    assert.deepEqual(portal.clicks, [label]);
  }
});

test("the live Stripe cancellation button ignores its hidden progress label", () => {
  const controls = [{ label: "Cancel plan", text: "Cancel plan\nConfirming..." }];
  const lines = review.slice(0, 3);
  const visibleProgress = fixture({ lines, controls });
  const fingerprint = visibleProgress.run("inspect").fingerprint;
  assert.equal(visibleProgress.run("cancel", fingerprint).status, "blocked");
  assert.deepEqual(visibleProgress.clicks, []);

  const idleStripe = fixture({
    lines,
    merchantUrl: "https://cursor.sh/",
    controls: [{ ...controls[0], hiddenCopy: "Confirming..." }],
  });
  assert.equal(idleStripe.run("inspect").status, "review");
  assert.equal(idleStripe.run("cancel", fingerprint).status, "submitted");
  assert.deepEqual(idleStripe.clicks, ["Cancel plan"]);
});

test("changed dates, amounts, subscription, and unavailable controls require a new review", () => {
  const { fingerprint } = fixture().run("inspect");
  for (const options of [
    { lines: review.map((line) => line.replace("December 18", "December 19")) },
    { lines: review.map((line) => line.replace("$31.88", "$36.88")) },
    { pagePath: path.replace("sub_X8Y9", "sub_Another") },
    { controls: ["Redeem offer", { label: "Cancel plan", ariaDisabled: true }] },
    { controls: ["Redeem offer", "Cancel plan", "Cancel plan"] },
  ]) {
    const portal = fixture(options);
    assert.equal(portal.run("cancel", fingerprint).status, "blocked");
    assert.deepEqual(portal.clicks, []);
  }
});

test("a review can explicitly approve cancellation with no retention offer", () => {
  const portal = fixture({ lines: review.slice(0, 3), controls: ["Cancel plan"] });
  const terms = portal.run("inspect");
  assert.equal(terms.status, "review");
  assert.equal(terms.offer, null);
  assert.equal(portal.run("redeem", terms.fingerprint).status, "blocked");
  assert.equal(portal.run("cancel", terms.fingerprint).status, "submitted");
  assert.deepEqual(portal.clicks, ["Cancel plan"]);
});

test("a redemption receipt remains pending until independent plan details show the discount", () => {
  const receipt = fixture({
    lines: [
      "Special offer redeemed",
      "Your Cursor Pro Plus plan is 50% off your next invoice",
      "$31.88 for your next charge, then $63.75/month",
    ],
    controls: ["Done"],
  });
  assert.equal(receipt.run("verify").status, "pending");
  assert.deepEqual(receipt.clicks, []);

  const details = fixture({ lines: activeDiscount, controls: [] });
  assert.deepEqual(details.run("verify"), {
    status: "retained",
    subscription: "sub_X8Y9",
    plan: "Cursor Pro Plus",
    effectiveDate: "2026-12-18",
    offer: { nextPrice: "$31.88", detail: "Loyalty discount 50" },
  });
  assert.deepEqual(details.clicks, []);
});

test("incomplete plan evidence cannot establish retention or cancellation", () => {
  for (const lines of [
    activeDiscount.filter((line) => !line.startsWith("$")),
    activeDiscount.map((line) => line.replace("Dec 18", "Feb 30")),
    ["Cursor Pro Plus", "Your plan stays active until December 18, 2026."],
  ]) {
    const portal = fixture({ lines, controls: [] });
    assert.equal(portal.run("verify").status, "pending");
    assert.deepEqual(portal.clicks, []);
  }
});

test("portal controls prefer their accessible label and permit exact rendered fallback", () => {
  for (const options of [
    {
      merchantText: "Back",
      controls: [
        { label: "Redeem offer", ariaLabel: "Redeem offer", text: "Loading…" },
        "Cancel plan",
      ],
    },
    {
      merchantLabel: null,
      merchantText: "Return to Cursor",
      controls: [
        { label: "Redeem offer", text: "Redeem offer\nLoading..." },
        "Cancel plan",
      ],
    },
  ]) {
    const portal = fixture(options);
    const terms = portal.run("inspect");
    assert.equal(terms.status, "review");
    assert.equal(portal.run("redeem", terms.fingerprint).status, "submitted");
    assert.deepEqual(portal.clicks, ["Redeem offer"]);
  }

  const portal = fixture({
    controls: [
      { label: "Redeem offer", ariaLabel: "Redeem offer", text: "Loading…" },
      { label: "Alternate redemption", ariaLabel: "Redeem offer" },
      "Cancel plan",
    ],
  });
  assert.equal(portal.run("inspect").status, "blocked");
  assert.deepEqual(portal.clicks, []);
});

test("only independent plan details with a renewal control can verify cancellation", () => {
  const scheduled = [
    "Cursor Pro Plus",
    "Cancellation scheduled",
    "Your plan will end on December 18, 2026.",
  ];
  for (const control of ["Renew plan", "Resume plan"]) {
    const portal = fixture({ lines: scheduled, controls: [control] });
    assert.deepEqual(portal.run("verify"), {
      status: "cancelled",
      subscription: "sub_X8Y9",
      plan: "Cursor Pro Plus",
      effectiveDate: "2026-12-18",
      offer: null,
    });
    assert.deepEqual(portal.clicks, []);
  }
  for (const [lines, controls] of [
    [scheduled, ["Done"]],
    [scheduled, [{ label: "Resume plan", ariaDisabled: true }]],
    [[...scheduled, "Your plan will end on January 18, 2027."], ["Resume plan"]],
    [[...scheduled, "Review your changes"], ["Resume plan"]],
    [["Cancellation complete", "Cursor Pro Plus"], ["Done"]],
  ]) {
    const portal = fixture({ lines, controls });
    assert.equal(portal.run("verify").status, "pending");
    assert.deepEqual(portal.clicks, []);
  }
});

test("current Stripe details verify scheduled cancellation without clicking Reactivate plan", () => {
  const details = "/p/session/subscriptions/sub_X8Y9";
  const reactivate = { label: "Reactivate plan", href: origin + details + "/reactivate?secret=fixture-secret" };
  const scheduled = ["Cursor Pro Plus", "Ends Dec 18, 2026", "Reactivate plan", "No charges scheduled"];
  const portal = fixture({
    pagePath: details + "?secret=fixture-secret",
    lines: scheduled,
    controls: [],
    links: [reactivate],
  });

  assert.deepEqual(portal.run("verify"), {
    status: "cancelled",
    subscription: "sub_X8Y9",
    plan: "Cursor Pro Plus",
    effectiveDate: "2026-12-18",
    offer: null,
  });
  assert.deepEqual(portal.clicks, []);
});

test("current Stripe cancellation proof rejects mismatched links and conflicting or incomplete details", () => {
  const details = "/p/session/subscriptions/sub_X8Y9";
  const reactivate = { label: "Reactivate plan", href: origin + details + "/reactivate" };
  const scheduled = ["Cursor Pro Plus", "Ends Dec 18, 2026", "Reactivate plan", "No charges scheduled"];
  for (const options of [
    { pagePath: "/p/session" },
    { pagePath: details + "/cancel/success" },
    { lines: ["Plan canceled", "Cursor Pro Plus", "Access ends on December 18, 2026"] },
    { lines: [...scheduled, "Plan canceled"] },
    { lines: [...scheduled, "Ends Jan 18, 2027"] },
    { lines: [...scheduled, "Your plan will end on January 18, 2027."] },
    { lines: [...scheduled, "Cancel plan"] },
    { lines: [...scheduled, "$31.88 due Dec 18, 2026"] },
    { lines: scheduled.map((line) => line.replace("Dec 18", "Feb 30")) },
    { lines: scheduled.filter((line) => line !== "No charges scheduled") },
    { links: [] },
    { links: [reactivate, { ...reactivate, href: origin + details + "/update" }] },
    { links: [{ ...reactivate, ariaDisabled: true }] },
    { links: [{ ...reactivate, hidden: true }] },
    { links: [{ ...reactivate, href: origin + "/p/session/subscriptions/sub_Another/reactivate" }] },
    { links: [{ ...reactivate, href: "https://example.test" + details + "/reactivate" }] },
    { links: [{ ...reactivate, href: "https://name@billing.stripe.com" + details + "/reactivate" }] },
  ]) {
    const portal = fixture({ pagePath: details, lines: scheduled, controls: [], links: [reactivate], ...options });
    assert.notEqual(portal.run("verify").status, "cancelled", JSON.stringify(options));
    assert.deepEqual(portal.clicks, []);
  }

  const wrongAccount = fixture({
    pagePath: details, lines: scheduled, controls: [], links: [reactivate],
    billingAccount: "another@example.test",
  });
  assert.equal(wrongAccount.run("verify").status, "blocked");
  assert.deepEqual(wrongAccount.clicks, []);
});
