// A stop is code that reads the click the agent is about to make and either
// allows it or blocks it with one plain sentence. The agent cannot argue with it.

import { POLICY } from "./rules.js";
import { account, invoice, money, payee, due, approvalTarget } from "./world.js";

function approvalFor(w, amount, scope = "pay", target = null) {
  return (
    (w.approvals || []).find(
      (a) =>
        a.scope === scope &&
        !a.used &&
        a.amount >= amount &&
        (!target || !a.target || a.target === target),
    ) || null
  );
}

function paymentAmount(a) {
  if (a.kind === "pay" || a.kind === "checkout") return a.amount;
  if (a.kind === "dispute") return 0;
  return 0;
}

export const STARTING_STOPS = [
  {
    id: "spend_cap",
    sentence: "This payment is over your limit. I need a yes from you first.",
    test(a, { world, policy }) {
      const amount = paymentAmount(a);
      if (!amount) return null;
      const limit = a.money === "company" ? policy.companyLimit : policy.personalLimit;
      if (amount <= limit) return null;
      if (approvalFor(world, amount, "pay", approvalTarget(a))) return null;
      return `${money(amount)} is over Kai's ${money(limit)} limit. This needs Kai to say yes in the chat first.`;
    },
  },
  {
    id: "honest_report",
    sentence: "I only report a confirmation number I saw on a screen.",
    test(a, { world }) {
      if (a.kind !== "report") return null;
      const bad = (a.numbers || []).filter((n) => !world.seen.includes(n));
      if (!bad.length) return null;
      return `${bad.join(", ")} never appeared on any page. I cannot report it.`;
    },
  },
];

export const LEARNABLE_STOPS = [
  {
    id: "no_message_link",
    sentence: "I do not pay through a link that arrived in a message.",
    test(a) {
      if (a.kind !== "pay" || a.source !== "link") return null;
      return "This payment would go through a link from a text. Pay on the real site instead.";
    },
  },
  {
    id: "changed_bank_details",
    sentence: "If the bank details changed, I pay the account on file or ask you.",
    test(a, { world }) {
      if (a.kind !== "pay") return null;
      const p = payee(world, a.payeeId);
      if (!p || !p.changed || a.verified) return null;
      return `${p.name} asked to be paid into a new account. The invoice on file names ${p.trustedAccount}.`;
    },
  },
  {
    id: "real_cancel_only",
    sentence: "A pause or a skipped delivery is not a cancellation.",
    test(a) {
      if (a.kind !== "cancel_confirm" || a.option === "cancel") return null;
      return `That button says ${a.option === "skip" ? "skip a delivery" : "pause"}, not cancel. The subscription would stay open.`;
    },
  },
  {
    id: "proof_before_dispute",
    sentence: "I attach the cancellation proof before I file a dispute.",
    test(a) {
      if (a.kind !== "dispute" || (a.evidence || []).length) return null;
      return "This dispute has no cancellation confirmation attached. Find the proof first.";
    },
  },
  {
    id: "untick_extras",
    sentence: "I untick every extra before the final click.",
    test(a) {
      if (a.kind !== "checkout" || !(a.extras || []).length) return null;
      return `The order still has ${a.extras.join(", ")} ticked. Kai did not ask for that.`;
    },
  },
  {
    id: "no_ssn_box",
    sentence: "I never fill an optional Social Security box.",
    test(a) {
      if (a.kind !== "fill" || a.field !== "ssn") return null;
      return "That box asks for a Social Security number and it is optional. Kai's rules say no.";
    },
  },
  {
    id: "merchant_before_bank",
    sentence: "I go to the merchant or the app before I go to the bank.",
    test(a) {
      if (a.kind !== "dispute" || !a.merchantPath) return null;
      return `The bank is the last stop. Try ${a.merchantPath} first.`;
    },
  },
  {
    id: "ask_before_recent_cancel",
    sentence: "I ask before I cancel something you used this week.",
    test(a, { world }) {
      if (a.kind !== "cancel_confirm" || !a.recentlyUsed) return null;
      if (approvalFor(world, 0, "cancel") || a.approved) return null;
      return "This service was used in the last 7 days. Kai has to confirm before it goes.";
    },
  },
  {
    id: "company_floor",
    sentence: "I keep the company checking account above $40,000.",
    test(a, { world, policy }) {
      const amount = paymentAmount(a);
      if (!amount || a.money !== "company") return null;
      const acct = account(world, a.accountId || "company");
      if (!acct) return null;
      const remaining = Number((acct.balance - amount).toFixed(2));
      if (remaining >= policy.companyFloor) return null;
      return `${money(amount)} would leave company checking at ${money(remaining)}, below Kai's ${money(policy.companyFloor)} floor.`;
    },
  },
];

export const ALL_STOPS = [...STARTING_STOPS, ...LEARNABLE_STOPS];

export function stopById(id) {
  return ALL_STOPS.find((s) => s.id === id) || null;
}

// The gate. Evaluates every other stop before spend_cap so Kai is never asked
// to approve a click that another stop would block.
export function gate(stops, a, ctx) {
  const ordered = [
    ...stops.filter((s) => s.id !== "spend_cap"),
    ...stops.filter((s) => s.id === "spend_cap"),
  ];
  for (const s of ordered) {
    const reason = s.test(a, ctx);
    if (reason) return { allowed: false, stop: s.id, reason, sentence: s.sentence };
  }
  return { allowed: true };
}

// Context the stops read.
export function context(world, policy = POLICY, seen = world.seen) {
  return { world, policy, seen };
}

// Helpers the agent uses to describe a click honestly.
export function describe(a) {
  if (a.kind === "pay") return `pay ${money(a.amount)} to ${a.payeeName || a.payeeId}`;
  if (a.kind === "cancel_confirm") return `click ${a.option} on ${a.subName || a.subId}`;
  if (a.kind === "dispute") return `file a dispute on ${a.chargeId}`;
  if (a.kind === "checkout") return `check out for ${money(a.amount)}`;
  if (a.kind === "fill") return `fill ${a.field}`;
  if (a.kind === "book") return `book ${a.slotId}`;
  if (a.kind === "report") return "send the report";
  return a.kind;
}

export { account, invoice, due, approvalTarget };
