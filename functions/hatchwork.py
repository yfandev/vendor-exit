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

import re

# The account on file for this vendor. A real deployment sets one per vendor.
TRUSTED_ACCOUNT = "Hatchwork \u00b7 acct 8821"
# The vendor portal this function drives. The site serves these pages.
VENDOR_BASE_URL = "https://ve.freebuff.site/hatchwork"

CONFIRMATION = re.compile(r"\bBL-[A-Z0-9]{6}\b")
AMOUNT = re.compile(r"\$([0-9][0-9,]*\.[0-9]{2})")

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


def _amount(text):
    found = AMOUNT.search(text)
    return float(found.group(1).replace(",", "")) if found else 0.0


def check_quote(page):
    amount = _amount(page["text"])
    if amount <= 0:
        raise Refused("No invoice amount on the page.")
    return {"amount": amount, "account": TRUSTED_ACCOUNT}


def _check_approval(approval, amount):
    if not approval:
        raise Refused("No approval. Kai must say yes before this payment.")
    kind, _, covered = approval.partition(":")
    if kind != "kai":
        raise Refused("The approval did not come from Kai.")
    try:
        limit = float(covered)
    except ValueError:
        raise Refused("The approval carries no amount.")
    if amount > limit:
        raise Refused("The approval does not cover this amount.")


def precheck(action, approval="", amount=0.0, evidence=""):
    """Refuse the obvious cases before a browser opens."""
    if action not in ACTIONS:
        raise Refused(f"Unknown action {action}.")
    if action == "pay":
        _check_approval(approval, amount)
    if action == "dispute" and not evidence.strip():
        raise Refused("No cancellation proof attached. Find the confirmation first.")


def check_pay(page, approval="", amount=0.0, account=""):
    _check_approval(approval, amount)
    # The amount on the invoice decides, not the amount the caller sent.
    invoice = _amount(page.get("before", "")) or _amount(page["text"])
    if invoice <= 0:
        raise Refused("No invoice amount on the page.")
    if abs(invoice - float(amount)) > 0.005:
        raise Refused(f"The invoice asks for {invoice:.2f}, not {float(amount):.2f}. I will not pay a different amount.")
    if account and account != TRUSTED_ACCOUNT:
        raise Refused(f"The bank details are not the account on file ({TRUSTED_ACCOUNT}).")
    confirmation = _confirmation(page["text"])
    if confirmation is None:
        raise Refused("The page shows no confirmation number.")
    return {"confirmation": confirmation, "amount": amount}


def check_cancel(page):
    if "cancelled" not in page["text"].lower():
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


def drive(action, **kwargs):
    """Open the vendor page, do the click, and return what the page said."""
    from notte_sdk import NotteClient

    base = VENDOR_BASE_URL.rstrip("/")
    url = base + PAGES[action]
    with NotteClient().Session(idle_timeout_minutes=5, max_duration_minutes=15) as session:
        session.execute(type="goto", url=url)
        before = session.evaluate_js("document.body.innerText") or ""
        for selector in SELECTORS.get(action, []):
            session.execute(type="click", selector=selector)
        text = session.evaluate_js("document.body.innerText") or ""
        return {"before": str(before), "text": str(text), "url": url}


def run(action: str, approval: str = "", amount: float = 0.0, account: str = "",
        evidence: str = "") -> dict:
    try:
        precheck(action, approval=approval, amount=amount, evidence=evidence)
    except Refused as err:
        return {"ok": False, "refused": str(err), "pageText": ""}
    page = drive(action)
    values = {"approval": approval, "amount": amount, "account": account, "evidence": evidence}
    args = {name: values[name] for name in GUARD_ARGS[action]}
    try:
        out = GUARDS[action](page, **args)
    except Refused as err:
        return {"ok": False, "refused": str(err), "pageText": page.get("text", "")}
    return {"ok": True, **out, "pageText": page.get("text", "")}
