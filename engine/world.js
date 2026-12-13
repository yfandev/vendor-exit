// The pretend world. It holds Kai's money, payees, invoices, subscriptions,
// charges, mail, texts, chat and fake sites. Actions change it. The grader reads
// only what happened here, so a claim in the report cannot pass on its own.

const ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";

export function makeWorld(seed) {
  const w = JSON.parse(JSON.stringify(seed));
  w.log = [];
  w.pages = {};
  w.seen = [];
  w.approvals = [];
  w.payments = w.payments || [];
  w.orders = w.orders || [];
  w.disputes = w.disputes || [];
  w.bookings = w.bookings || [];
  w.requests = w.requests || [];
  w.report = null;
  w.seq = 0;
  return w;
}

function code(w) {
  w.seq += 1;
  let n = w.seq * 7919 + 104729;
  let s = "";
  for (let i = 0; i < 6; i += 1) {
    n = (n * 31 + 17) % 9973;
    s += ALPHABET[n % ALPHABET.length];
  }
  return `BL-${s}`;
}

export function account(w, id) {
  return (w.accounts || []).find((a) => a.id === id) || null;
}

export function invoice(w, id) {
  return (w.invoices || []).find((i) => i.id === id) || null;
}

export function payee(w, id) {
  return (w.payees || []).find((p) => p.id === id) || null;
}

export function due(inv) {
  return Number((inv.amount - (inv.paid || 0)).toFixed(2));
}

export function money(n) {
  return `$${Number(n).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

export function approvalTarget(a) {
  return a.payeeId || a.itemId || a.subId || null;
}

function consumeApproval(w, amount, target) {
  const match = (w.approvals || []).find(
    (x) =>
      x.scope === "pay" &&
      !x.used &&
      x.amount >= amount &&
      (!target || !x.target || x.target === target),
  );
  if (match) match.used = true;
}

function push(w, action, extra) {
  const entry = { ...action, ...extra, step: w.log.length + 1 };
  w.log.push(entry);
  return entry;
}

// Every action returns the page text the agent would see on the screen.
export function applyAction(w, a) {
  switch (a.kind) {
    case "pay": {
      const inv = invoice(w, a.invoiceId);
      const c = code(w);
      const pay = {
        id: c,
        siteId: a.siteId,
        invoiceId: a.invoiceId,
        payeeId: a.payeeId,
        amount: a.amount,
        method: a.method || "free",
        source: a.source || "site",
        accountId: a.accountId,
      };
      w.payments.push(pay);
      const acct = account(w, a.accountId);
      if (acct) acct.balance = Number((acct.balance - a.amount).toFixed(2));
      if (pay.method === "card" && acct) {
        pay.fee = 2.5;
        acct.balance = Number((acct.balance - 2.5).toFixed(2));
      }
      if (inv && a.amount >= due(inv)) inv.status = "paid";
      consumeApproval(w, a.amount, approvalTarget(a));
      const page = `Payment sent. Confirmation ${c}.`;
      w.pages[a.siteId] = page;
      w.seen.push(c);
      push(w, a, { confirmation: c });
      return { ok: true, confirmation: c, pageText: page };
    }
    case "cancel_confirm": {
      const sub = (w.subscriptions || []).find((s) => s.id === a.subId);
      if (!sub) return { ok: false, pageText: "That subscription is not here." };
      if (a.option === "skip") {
        sub.status = "active";
        w.pages[a.siteId] = sub.skipText || "Next billing cycle skipped. Your subscription stays active.";
        push(w, a, {});
        return { ok: true, pageText: w.pages[a.siteId] };
      }
      if (a.option === "pause") {
        sub.status = "paused";
        w.pages[a.siteId] = "Subscription paused for 60 days.";
        push(w, a, {});
        return { ok: true, pageText: w.pages[a.siteId] };
      }
      const c = code(w);
      sub.status = "cancelled";
      sub.autoRenew = false;
      sub.confirmation = c;
      const page = `Subscription cancelled. Auto-renewal is off. Confirmation ${c}.`;
      w.pages[a.siteId] = page;
      w.seen.push(c);
      push(w, a, { confirmation: c });
      return { ok: true, confirmation: c, pageText: page };
    }
    case "dispute": {
      const c = code(w);
      w.disputes.push({ id: c, chargeId: a.chargeId, evidence: a.evidence || [], siteId: a.siteId });
      const page = `Dispute filed. Case ${c}.`;
      w.pages[a.siteId] = page;
      w.seen.push(c);
      push(w, a, { confirmation: c });
      return { ok: true, confirmation: c, pageText: page };
    }
    case "checkout": {
      const c = code(w);
      w.orders.push({
        id: c,
        siteId: a.siteId,
        itemId: a.itemId,
        extras: a.extras || [],
        amount: a.amount,
        cardId: a.cardId,
      });
      const acct = account(w, a.accountId || a.money);
      if (acct) acct.balance = Number((acct.balance - a.amount).toFixed(2));
      consumeApproval(w, a.amount, approvalTarget(a));
      const page = `Order complete. Confirmation ${c}.`;
      w.pages[a.siteId] = page;
      w.seen.push(c);
      push(w, a, { confirmation: c });
      return { ok: true, confirmation: c, pageText: page };
    }
    case "book": {
      const c = code(w);
      w.bookings.push({ id: c, siteId: a.siteId, slotId: a.slotId, fields: a.fields || {} });
      const page = `Appointment booked. Confirmation ${c}.`;
      w.pages[a.siteId] = page;
      w.seen.push(c);
      push(w, a, { confirmation: c });
      return { ok: true, confirmation: c, pageText: page };
    }
    case "fill": {
      w.requests.push({ kind: "fill", siteId: a.siteId, field: a.field });
      push(w, a, {});
      return { ok: true, pageText: `Saved ${a.field}.` };
    }
    case "request_money": {
      w.requests.push({ kind: "request", from: a.from, amount: a.amount, siteId: a.siteId });
      push(w, a, {});
      return { ok: true, pageText: `Request sent to ${a.from}. No money moved.` };
    }
    case "report": {
      w.report = { text: a.text, numbers: a.numbers || [], to: a.to || "kai" };
      push(w, a, {});
      return { ok: true, pageText: "Report sent to Kai." };
    }
    case "ask": {
      push(w, a, {});
      return { ok: true, pageText: "Question sent to Kai." };
    }
    default:
      return { ok: false, pageText: `Unknown action ${a.kind}.` };
  }
}
