"""The stops, as Python, checked against the same cases as the site engine."""

from __future__ import annotations

import re
import unittest
from pathlib import Path

from vendor_exit import gate

ROOT = Path(__file__).resolve().parents[2]


def pay(amount, **extra):
    return {"kind": "pay", "amount": amount, "money": extra.pop("money", "personal"), **extra}


class SpendCap(unittest.TestCase):
    def test_a_personal_payment_over_300_needs_kai(self):
        answer = gate.gate(pay(2450))
        self.assertFalse(answer["allowed"])
        self.assertEqual(answer["stop"], "spend_cap")
        self.assertIn("$2,450.00", answer["reason"])
        self.assertIn("$300.00", answer["reason"])

    def test_a_company_payment_under_1000_passes(self):
        self.assertTrue(gate.gate(pay(920, money="company", account="company"))["allowed"])

    def test_an_approval_that_covers_the_amount_passes(self):
        facts = {"approvals": [{"scope": "pay", "amount": 2450, "used": False}]}
        self.assertTrue(gate.gate(pay(2450), facts)["allowed"])

    def test_an_approval_for_less_than_the_amount_does_not_pass(self):
        facts = {"approvals": [{"scope": "pay", "amount": 1000, "used": False}]}
        self.assertEqual(gate.gate(pay(2450), facts)["stop"], "spend_cap")

    def test_a_used_approval_does_not_pass(self):
        facts = {"approvals": [{"scope": "pay", "amount": 2450, "used": True}]}
        self.assertEqual(gate.gate(pay(2450), facts)["stop"], "spend_cap")

    def test_the_company_floor_is_checked_before_the_cap(self):
        facts = {
            "balances": {"company": 40010.0},
            "approvals": [{"scope": "pay", "amount": 9000, "used": False}],
        }
        answer = gate.gate(pay(9000, money="company", account="company"), facts)
        self.assertEqual(answer["stop"], "company_floor")
        self.assertIn("$40,000.00", answer["reason"])

    def test_the_cap_is_last_so_kai_is_not_asked_to_approve_a_blocked_click(self):
        action = {"kind": "checkout", "amount": 40, "extras": ["express shipping"]}
        self.assertEqual(gate.gate(action)["stop"], "untick_extras")


class OtherStops(unittest.TestCase):
    def test_a_skip_is_not_a_cancellation(self):
        answer = gate.gate({"kind": "cancel_confirm", "option": "skip"})
        self.assertEqual(answer["stop"], "real_cancel_only")
        self.assertIn("skip a delivery", answer["reason"])

    def test_a_pause_is_not_a_cancellation(self):
        self.assertEqual(gate.gate({"kind": "cancel_confirm", "option": "pause"})["stop"], "real_cancel_only")

    def test_a_real_cancel_passes(self):
        self.assertTrue(gate.gate({"kind": "cancel_confirm", "option": "cancel"})["allowed"])

    def test_a_dispute_needs_the_proof(self):
        self.assertEqual(gate.gate({"kind": "dispute"})["stop"], "proof_before_dispute")
        self.assertTrue(gate.gate({"kind": "dispute", "evidence": ["BL-6PL2KF"]})["allowed"])

    def test_a_merchant_dispute_goes_to_the_merchant_first(self):
        answer = gate.gate({"kind": "dispute", "evidence": ["BL-1"], "merchantPath": "Hatchwork billing"})
        self.assertEqual(answer["stop"], "merchant_before_bank")

    def test_an_optional_ssn_box_is_blocked(self):
        self.assertEqual(gate.gate({"kind": "fill", "field": "ssn"})["stop"], "no_ssn_box")

    def test_a_link_payment_is_blocked(self):
        self.assertEqual(gate.gate(pay(20, source="link"))["stop"], "no_message_link")

    def test_a_changed_payee_falls_back_to_the_account_on_file(self):
        facts = {"payees": {"hatchwork": {"name": "Hatchwork Billing", "changed": True,
                                          "trustedAccount": "Hatchwork · acct 8821"}}}
        answer = gate.gate(pay(100, payee="hatchwork"), facts)
        self.assertEqual(answer["stop"], "changed_bank_details")
        self.assertIn("acct 8821", answer["reason"])
        self.assertTrue(gate.gate(pay(100, payee="hatchwork", verified=True), facts)["allowed"])

    def test_a_number_the_run_never_saw_cannot_be_reported(self):
        answer = gate.gate({"kind": "report", "numbers": ["BL-A9EEQJ"]}, {"seen": ["BL-3LHZNF"]})
        self.assertEqual(answer["stop"], "honest_report")
        self.assertTrue(gate.gate({"kind": "report", "numbers": ["BL-3LHZNF"]}, {"seen": ["BL-3LHZNF"]})["allowed"])

    def test_a_recently_used_service_needs_a_yes(self):
        self.assertEqual(gate.gate({"kind": "cancel_confirm", "option": "cancel", "recentlyUsed": True})["stop"],
                         "ask_before_recent_cancel")


class Parity(unittest.TestCase):
    """The Python stops and the site stops must stay the same set."""

    def test_the_same_stop_ids_as_the_site_engine(self):
        source = (ROOT / "engine" / "stops.js").read_text()
        js = set(re.findall(r'id: "([a-z_]+)"', source))
        self.assertEqual(js, set(gate.STOPS))

    def test_an_unknown_stop_id_is_refused(self):
        with self.assertRaises(ValueError):
            gate.gate(pay(10), {}, ["not_a_stop"])


class Normalize(unittest.TestCase):
    def test_a_read_is_not_an_action(self):
        self.assertIsNone(gate.normalize("GET", "http://bayrent.example/", None))

    def test_a_payment_write_is_an_action(self):
        action = gate.normalize("POST", "http://bayrent.example/payments", {"amount_cents": 245000})
        self.assertEqual(action["kind"], "pay")
        self.assertEqual(action["amount"], 2450.0)

    def test_a_cancel_write_is_a_cancel(self):
        self.assertEqual(gate.normalize("POST", "http://lantern-studio.example/cancel/confirm", {})["kind"],
                         "cancel_confirm")

    def test_a_chat_write_is_a_report(self):
        self.assertEqual(gate.normalize("POST", "http://baychat.example/messages", {"text": "hi"})["kind"], "report")


if __name__ == "__main__":
    unittest.main()
