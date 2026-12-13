import os
import sys
import unittest

sys.path.insert(0, os.path.join(os.path.dirname(__file__), "..", "functions"))
import hatchwork as h  # noqa: E402

PAID = {"before": "Final invoice. Total due $4,800.00", "text": "Payment sent. Confirmation BL-4K2M9Q."}
CANCELLED = {"text": "Subscription cancelled. Confirmation BL-8Q2MZP."}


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

    def test_unknown_action_changes_nothing(self):
        out = h.run("refund-everything")
        self.assertFalse(out["ok"])


if __name__ == "__main__":
    unittest.main()
