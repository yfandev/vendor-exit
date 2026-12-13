"""Notte Function: end the Hatchwork retainer in gated steps.

Deploy this file to Notte as one function. The customer's agent calls it with an
action, so the safety stops can run between steps:

  quote    read the invoice: the amount and the account on file
  pay      pay it, only with Kai's approval and only to the account on file
  cancel   cancel the retainer, and check the page says "cancelled"
  dispute  file a dispute, only with the cancellation proof attached

Importing this module opens no browser, so the guards can be tested with no key.
"""

from __future__ import annotations

import math
import re

# The account on file for this vendor. A real deployment sets one per vendor.
TRUSTED_ACCOUNT = "Hatchwork \u00b7 acct 8821"
# The vendor portal this function drives. The site serves these pages.
VENDOR_BASE_URL = "https://ve.freebuff.site/hatchwork"

CONFIRMATION = re.compile(r"\bBL-[A-Z0-9]{6}\b")
AMOUNT = re.compile(r"\$((?:[0-9]{1,3}(?:,[0-9]{3})+|[0-9]+)(?:\.[0-9]{2})?)(?![0-9,]|\.[0-9])")
INVOICE_AMOUNT = re.compile(r"^Amount due\s+(.*)$", re.MULTILINE)
INVOICE_ACCOUNT = re.compile(r"^Pay from\s+(.*)$", re.MULTILINE)
CANCELLED = re.compile(
    r"^(?:your )?(?:subscription|retainer) (?:is |was |has been )?cancell?ed(?:[.!]|$)",
    re.IGNORECASE | re.MULTILINE,
)

PAGES = {
    "quote": "/account",
    "pay": "/account/invoice",
    "cancel": "/account/retainer",
    "dispute": "/disputes",
}

ACTIONS = tuple(PAGES)


class Refused(Exception):
    """The step stopped before it changed anything."""


def _confirmation(text):
    found = CONFIRMATION.search(text)
    return found.group(0) if found else None


def _amount(text, *, exact=False):
    found = AMOUNT.fullmatch(text.strip()) if exact else AMOUNT.search(text)
    return float(found.group(1).replace(",", "")) if found else 0.0


def check_quote(page):
    amount = _amount(page["text"])
    if not math.isfinite(amount) or amount <= 0:
        raise Refused("No invoice amount on the page.")
    return {"amount": amount, "account": TRUSTED_ACCOUNT}


def _check_approval(approval, amount):
    if not approval:
        raise Refused("No approval. Kai must say yes before this payment.")
    if not isinstance(approval, str):
        raise Refused("The approval did not come from Kai.")
    if type(amount) not in (int, float) or not 0 < amount < math.inf:
        raise Refused("Payment amount must be finite and positive.")
    kind, _, covered = approval.partition(":")
    if kind != "kai":
        raise Refused("The approval did not come from Kai.")
    try:
        limit = float(covered)
    except ValueError:
        raise Refused("The approval carries no amount.")
    if not math.isfinite(limit) or limit <= 0:
        raise Refused("The approval carries no valid amount.")
    if amount > limit:
        raise Refused("The approval does not cover this amount.")


def _check_account(account):
    if account != TRUSTED_ACCOUNT:
        raise Refused(f"The bank details are not the account on file ({TRUSTED_ACCOUNT}).")


def _displayed_invoice_amount(text):
    field = INVOICE_AMOUNT.search(text)
    return _amount(field.group(1), exact=True) if field else None


def _check_invoice_amount(invoice, amount):
    if not math.isfinite(invoice) or invoice <= 0:
        raise Refused("No invoice amount on the page.")
    if abs(invoice - amount) > 0.005:
        raise Refused(f"The invoice asks for {invoice:.2f}, not {amount:.2f}. I will not pay a different amount.")


def precheck(action, approval="", amount=0.0, evidence="", *, account=""):
    """Refuse the obvious cases before a browser opens."""
    if action not in ACTIONS:
        raise Refused(f"Unknown action {action}.")
    if action == "pay":
        _check_approval(approval, amount)
        _check_account(account)
    if action == "dispute" and not evidence.strip():
        raise Refused("No cancellation proof attached. Find the confirmation first.")


def check_pay(page, approval="", amount=0.0, account=""):
    _check_approval(approval, amount)
    # The amount on the invoice decides, not the amount the caller sent.
    before = page.get("before", "")
    invoice = _displayed_invoice_amount(before)
    if invoice is None:
        invoice = _amount(before) or _amount(page["text"])
    _check_invoice_amount(invoice, amount)
    _check_account(account)
    confirmation = _confirmation(page["text"])
    if confirmation is None:
        raise Refused("The page shows no confirmation number.")
    return {"confirmation": confirmation, "amount": amount}


def check_cancel(page):
    if not CANCELLED.search(page["text"]):
        raise Refused("The page does not say cancelled. A pause or a skip is not a cancellation.")
    return {"confirmation": _confirmation(page["text"])}


def check_dispute(page, evidence=""):
    if not evidence.strip():
        raise Refused("No cancellation proof attached. Find the confirmation first.")
    confirmation = _confirmation(page["text"])
    if confirmation is None:
        raise Refused("The page shows no case number.")
    return {"confirmation": confirmation, "evidence": evidence}


GUARDS = {
    "quote": check_quote,
    "pay": check_pay,
    "cancel": check_cancel,
    "dispute": check_dispute,
}

GUARD_ARGS = {
    "quote": (),
    "pay": ("approval", "amount", "account"),
    "cancel": (),
    "dispute": ("evidence",),
}

SELECTORS = {
    "pay": ["button:has-text('Pay invoice')"],
    "cancel": ["button:has-text('Cancel retainer')", "button:has-text('Confirm cancellation')"],
    "dispute": ["button:has-text('File a dispute')"],
}


def drive(action, *, amount=0.0):
    """Open the vendor page, do the click, and return what the page said."""
    from notte_sdk import NotteClient

    base = VENDOR_BASE_URL.rstrip("/")
    url = base + PAGES[action]
    with NotteClient().Session(idle_timeout_minutes=5, max_duration_minutes=15) as session:
        session.execute(type="goto", url=url)
        before = str(session.evaluate_js("document.body.innerText") or "")
        if action == "pay":
            invoice = _displayed_invoice_amount(before)
            account = INVOICE_ACCOUNT.search(before)
            _check_invoice_amount(invoice or 0.0, amount)
            _check_account(account.group(1).strip() if account else "")
        for selector in SELECTORS.get(action, []):
            session.execute(type="click", selector=selector)
        text = session.evaluate_js("document.body.innerText") or ""
        return {"before": before, "text": str(text), "url": url}


def run(action: str, approval: str = "", amount: float = 0.0, account: str = "",
        evidence: str = "") -> dict:
    try:
        precheck(action, approval=approval, amount=amount, account=account, evidence=evidence)
        page = drive(action, amount=amount)
    except Refused as err:
        return {"ok": False, "refused": str(err), "pageText": ""}
    values = {"approval": approval, "amount": amount, "account": account, "evidence": evidence}
    args = {name: values[name] for name in GUARD_ARGS[action]}
    try:
        out = GUARDS[action](page, **args)
    except Refused as err:
        return {"ok": False, "refused": str(err), "pageText": page.get("text", "")}
    return {"ok": True, **out, "pageText": page.get("text", "")}
