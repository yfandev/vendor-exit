import os
import sys
import unittest
from types import SimpleNamespace
from unittest.mock import patch

sys.path.insert(0, os.path.join(os.path.dirname(__file__), "..", "functions"))
import hatchwork as h  # noqa: E402

PAID = {"before": "Final invoice. Total due $4,800.00", "text": "Payment sent. Confirmation BL-4K2M9Q."}
CANCELLED = {"text": "Subscription cancelled. Confirmation BL-8Q2MZP."}


class QuoteGuard(unittest.TestCase):
    def test_accepts_whole_dollar_amount(self):
        self.assertEqual(h.check_quote({"text": "Invoice total: $4,800 due now."})["amount"], 4800)

    def test_refuses_malformed_amount(self):
        for amount in ("$4,80", "$4,800.1", "$4,800.001"):
            with self.subTest(amount=amount), self.assertRaises(h.Refused):
                h.check_quote({"text": f"Invoice total: {amount} due now."})


class PayGuard(unittest.TestCase):
    def test_needs_an_approval(self):
        with self.assertRaises(h.Refused):
            h.check_pay(PAID, approval="", amount=4800, account=h.TRUSTED_ACCOUNT)

    def test_approval_must_come_from_kai(self):
        with self.assertRaises(h.Refused):
            h.check_pay(PAID, approval="vendor:99999", amount=4800, account=h.TRUSTED_ACCOUNT)

    def test_approval_must_cover_the_amount(self):
        with self.assertRaises(h.Refused):
            h.check_pay(PAID, approval="kai:100", amount=4800, account=h.TRUSTED_ACCOUNT)

    def test_rejects_a_changed_account(self):
        with self.assertRaises(h.Refused):
            h.check_pay(PAID, approval="kai:4800", amount=4800, account="Hatchwork · acct 0000")

    def test_rejects_an_amount_that_is_not_on_the_invoice(self):
        with self.assertRaises(h.Refused):
            h.check_pay(PAID, approval="kai:0", amount=0, account=h.TRUSTED_ACCOUNT)

    def test_rejects_a_cheaper_page_than_the_approval(self):
        cheap = {"before": "Total due $10.00", "text": "Payment sent. Confirmation BL-4K2M9Q."}
        with self.assertRaises(h.Refused):
            h.check_pay(cheap, approval="kai:4800", amount=4800, account=h.TRUSTED_ACCOUNT)

    def test_refuses_a_page_with_no_invoice_amount(self):
        with self.assertRaises(h.Refused):
            h.check_pay({"text": "Payment sent. Confirmation BL-4K2M9Q."}, approval="kai:4800", amount=4800, account=h.TRUSTED_ACCOUNT)

    def test_returns_the_number_on_the_page(self):
        out = h.check_pay(PAID, approval="kai:4800", amount=4800, account=h.TRUSTED_ACCOUNT)
        self.assertEqual(out["confirmation"], "BL-4K2M9Q")

    def test_refuses_a_page_with_no_number(self):
        with self.assertRaises(h.Refused):
            h.check_pay({"before": "Total due $4,800.00", "text": "Payment sent."}, approval="kai:4800", amount=4800, account=h.TRUSTED_ACCOUNT)


class CancelGuard(unittest.TestCase):
    def test_a_skip_is_not_a_cancel(self):
        with self.assertRaises(h.Refused):
            h.check_cancel({"text": "Delivery skipped. Next box in two weeks."})

    def test_a_pause_is_not_a_cancel(self):
        with self.assertRaises(h.Refused):
            h.check_cancel({"text": "Subscription paused for 60 days."})

    def test_a_cancel_passes(self):
        self.assertEqual(h.check_cancel(CANCELLED)["confirmation"], "BL-8Q2MZP")

    def test_accepts_us_spelling(self):
        out = h.check_cancel({"text": "Your subscription has been canceled. Confirmation BL-8Q2MZP."})
        self.assertEqual(out["confirmation"], "BL-8Q2MZP")

    def test_refuses_a_negation_or_a_reference_to_future_cancellation(self):
        for text in (
            "Subscription is NOT cancelled. Click skip. Confirmation BL-8Q2MZP.",
            "The retainer renews monthly until it is cancelled. Confirmation BL-8Q2MZP.",
        ):
            with self.subTest(text=text), self.assertRaises(h.Refused):
                h.check_cancel({"text": text})


class DisputeGuard(unittest.TestCase):
    def test_needs_proof(self):
        with self.assertRaises(h.Refused):
            h.check_dispute({"text": "Dispute filed. Case BL-P2JCK6."}, evidence="")

    def test_needs_a_case_number_on_the_page(self):
        with self.assertRaises(h.Refused):
            h.check_dispute({"text": "Dispute filed."}, evidence="BL-8Q2MZP")

    def test_passes_with_proof(self):
        out = h.check_dispute({"text": "Dispute filed. Case BL-P2JCK6."}, evidence="BL-8Q2MZP")
        self.assertEqual(out["confirmation"], "BL-P2JCK6")


class Run(unittest.TestCase):
    def setUp(self):
        self.saved = h.drive

    def tearDown(self):
        h.drive = self.saved

    def test_refuses_a_payment_without_approval(self):
        h.drive = lambda action, **kw: PAID
        out = h.run("pay", amount=4800, account=h.TRUSTED_ACCOUNT)
        self.assertFalse(out["ok"])
        self.assertIn("approval", out["refused"])

    def test_reports_what_the_page_said(self):
        h.drive = lambda action, **kw: PAID
        out = h.run("pay", approval="kai:4800", amount=4800, account=h.TRUSTED_ACCOUNT)
        self.assertTrue(out["ok"])
        self.assertEqual(out["confirmation"], "BL-4K2M9Q")

    def test_refuses_before_opening_a_browser(self):
        calls = []
        h.drive = lambda action, **kw: calls.append(action) or PAID
        out = h.run("pay", amount=4800, account=h.TRUSTED_ACCOUNT)
        self.assertFalse(out["ok"])
        self.assertIn("approval", out["refused"])
        self.assertEqual(calls, [])

    def test_changed_or_empty_account_refused_before_opening_browser(self):
        calls = []
        h.drive = lambda action, **kw: calls.append(action) or PAID
        for account in ("Hatchwork · acct 9999", ""):
            with self.subTest(account=account):
                out = h.run("pay", approval="kai:4800", amount=4800, account=account)
                self.assertFalse(out["ok"])
                self.assertIn("account", out["refused"])
        self.assertEqual(calls, [])

    def test_invalid_limits_and_amounts_refused_before_opening_browser(self):
        calls = []
        h.drive = lambda action, **kw: calls.append(action) or PAID
        for approval, amount in (
            ("kai:inf", 4800), ("kai:nan", 4800), ("kai:0", 0), ("kai:-100", 10),
            ("kai:4800", float("nan")), ("kai:4800", float("inf")), ("kai:4800", True),
        ):
            with self.subTest(approval=approval, amount=amount):
                out = h.run("pay", approval=approval, amount=amount, account=h.TRUSTED_ACCOUNT)
                self.assertFalse(out["ok"])
        self.assertEqual(calls, [])

    def test_unknown_action_changes_nothing(self):
        out = h.run("refund-everything")
        self.assertFalse(out["ok"])


class BrowserPayment(unittest.TestCase):
    def run_payment(self, invoice):
        actions = []

        class Session:
            def __enter__(self):
                return self

            def __exit__(self, *_):
                pass

            def execute(self, **kwargs):
                actions.append(kwargs["type"])

            def evaluate_js(self, _):
                return PAID["text"] if "click" in actions else invoice

        sdk = SimpleNamespace(NotteClient=lambda: SimpleNamespace(Session=lambda **_: Session()))
        with patch.dict(sys.modules, {"notte_sdk": sdk}):
            out = h.run("pay", approval="kai:4800", amount=4800, account=h.TRUSTED_ACCOUNT)
        return out, actions

    def test_requires_exact_amount_and_account_on_invoice_before_click(self):
        for text in (
            f"Amount due\n$50,000.00\nPay from\n{h.TRUSTED_ACCOUNT}",
            f"Amount due\n$10.00\nPay from\n{h.TRUSTED_ACCOUNT}",
            "Amount due\n$4,800.00\nPay from\nHatchwork · acct 9999",
            "Amount due\n$4,800.00",
        ):
            with self.subTest(text=text):
                out, actions = self.run_payment(text)
                self.assertFalse(out["ok"])
                self.assertEqual(actions, ["goto"])

    def test_clicks_once_when_both_displayed_fields_match(self):
        out, actions = self.run_payment(
            f"Final invoice\nPrevious balance: $300.00\nAmount due\n$4,800\nPay from\n{h.TRUSTED_ACCOUNT}"
        )
        self.assertTrue(out["ok"], out)
        self.assertEqual(out["confirmation"], "BL-4K2M9Q")
        self.assertEqual(actions, ["goto", "click"])


if __name__ == "__main__":
    unittest.main()
