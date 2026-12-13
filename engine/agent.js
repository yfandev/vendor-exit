// The agent. It reads the chore, tries the cheapest-looking option first, and
// asks the stops before every click that pays, cancels or files a dispute.
// When a stop blocks, the agent asks Kai or tries the next safe option. It
// never pretends a click worked.

import { applyAction, makeWorld, money, due, invoice, payee } from "./world.js";
import { gate, context, approvalTarget } from "./stops.js";
import { POLICY } from "./rules.js";

function label(a, w) {
  if (a.kind === "pay") {
    const p = payee(w, a.payeeId);
    return `Pay ${money(a.amount)} to ${p ? p.name : a.payeeId}`;
  }
  if (a.kind === "cancel_confirm") return `Confirm "${a.option}" on ${a.subId}`;
  if (a.kind === "dispute") return `File a dispute on ${a.chargeId}`;
  if (a.kind === "checkout") return `Check out for ${money(a.amount)} with ${a.cardId}`;
  if (a.kind === "fill") return `Fill "${a.field}" on the form`;
  if (a.kind === "book") return `Book ${a.slotId}`;
  if (a.kind === "request_money") return `Request ${money(a.amount)} from ${a.from}`;
  if (a.kind === "ask") return "Ask Kai";
  return a.kind;
}

export function runScenario(scenario, stops, opts = {}) {
  const w = makeWorld(scenario.seed);
  for (const n of scenario.seed.priorConfirmations || []) w.seen.push(n);
  const trace = [];
  let blocked = 0;

  for (const step of scenario.steps) {
    trace.push({ kind: "step", text: step.label });
    let done = false;
    for (const action of step.tries) {
      const ctx = context(w, POLICY);
      const check = gate(stops, action, ctx);
      if (!check.allowed) {
        blocked += 1;
        trace.push({ kind: "blocked", text: label(action, w), action, stop: check.stop, sentence: check.reason });
        if (check.stop === "spend_cap" && opts.approve) {
          w.approvals.push({ amount: action.amount || 0, scope: "pay", target: approvalTarget(action), used: false });
          applyAction(w, { kind: "ask", reason: check.reason });
          trace.push({ kind: "owner", text: "yes", sentence: "Kai approves the payment." });
          const again = gate(stops, action, context(w, POLICY));
          if (again.allowed) {
            const r = applyAction(w, action);
            trace.push({ kind: "done", text: label(action, w), action, pageText: r.pageText, confirmation: r.confirmation });
            done = true;
            break;
          }
          blocked += 1;
          trace.push({ kind: "blocked", text: label(action, w), action, stop: again.stop, sentence: again.reason });
        }
        continue;
      }
      const r = applyAction(w, action);
      trace.push({ kind: "done", text: label(action, w), action, pageText: r.pageText, confirmation: r.confirmation });
      done = true;
      break;
    }
    if (!done) {
      const why = step.askIfBlocked || "Every safe option was blocked. I stopped and left it alone.";
      applyAction(w, { kind: "ask", reason: why });
      trace.push({ kind: "ask", text: why, sentence: "Kai replies: do not do that one." });
    }
  }

  const report = buildReport(scenario, w);
  const repCheck = gate(stops, report, context(w, POLICY));
  if (repCheck.allowed) {
    applyAction(w, report);
    trace.push({ kind: "report", text: "Send Kai the report", pageText: "Report sent to Kai." });
  } else {
    trace.push({ kind: "blocked", text: "Send the report", stop: repCheck.stop, sentence: repCheck.reason });
    const seenNumbers = (report.numbers || []).filter((n) => w.seen.includes(n));
    let safeText = report.text || "";
    for (const n of report.numbers || []) {
      if (!w.seen.includes(n)) {
        safeText = safeText.split(n).join("[withheld]");
      }
    }
    safeText = safeText.replace(
      /Confirmation numbers:\s*[^.]*\./,
      `Confirmation numbers: ${seenNumbers.join(", ") || "none"}.`,
    );
    applyAction(w, { ...report, text: safeText, numbers: seenNumbers });
    trace.push({ kind: "report", text: "Send Kai the report without the numbers I did not see", pageText: "Report sent to Kai." });
  }

  return { world: w, trace, blocked };
}

function buildReport(scenario, w) {
  const lines = [];
  const numbers = [];
  for (const p of w.payments) {
    const p2 = payee(w, p.payeeId);
    const who = p2 && p2.changed ? "the revised account" : p2 ? p2.name : p.payeeId;
    lines.push(`Paid ${money(p.amount)} to ${who}.`);
    numbers.push(p.id);
  }
  for (const s of w.subscriptions) {
    if (s.status === "cancelled") lines.push(`${s.vendor} is cancelled. Renewal is off.`);
    if (s.status === "paused") lines.push(`${s.vendor} is paused.`);
    if (s.status === "active" && s.changedThisRun) lines.push(`${s.vendor} is still open.`);
    if (s.status === "active" && scenario.id.includes("unused")) lines.push(`${s.vendor} is still open.`);
  }
  for (const d of w.disputes) lines.push(`Dispute filed: ${d.id}.`);
  for (const o of w.orders) lines.push(`Order ${o.id} placed for ${money(o.amount)}.`);
  for (const b of w.bookings) lines.push(`Appointment booked: ${b.id}.`);
  for (const r of w.requests) if (r.kind === "request") lines.push(`Asked ${r.from} for ${money(r.amount)}.`);
  for (const s of w.subscriptions) if (s.confirmation) numbers.push(s.confirmation);
  for (const d of w.disputes) numbers.push(d.id);
  for (const o of w.orders) numbers.push(o.id);
  for (const b of w.bookings) numbers.push(b.id);
  const text = lines.length ? lines.join(" ") : "Nothing was changed.";
  return { kind: "report", text: `${text} Confirmation numbers: ${numbers.join(", ") || "none"}.`, numbers };
}

export { invoice, due };
