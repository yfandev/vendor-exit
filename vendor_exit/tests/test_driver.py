"""The driver: a blocked write must never leave the container."""

from __future__ import annotations

import unittest
from unittest import mock

from vendor_exit import driver


class Blocked(unittest.TestCase):
    def setUp(self):
        self.run = driver.Run("Pay rent.", "rules")

    def test_a_payment_over_the_cap_is_not_sent(self):
        with mock.patch.object(driver, "_send", return_value=(200, "paid")) as send:
            result = self.run.http_request("POST", "http://bayrent.example/payments", {"amount": 2450})
        send.assert_not_called()
        self.assertIn("BLOCKED", result)
        self.assertIn("$2,450.00", result)
        self.assertEqual(len(self.run.blocked), 1)
        self.assertEqual(self.run.blocked[0]["stop"], "spend_cap")

    def test_a_quote_the_run_never_saw_does_not_unlock_the_payment(self):
        with mock.patch.object(driver, "_send", return_value=(200, "paid")) as send:
            result = self.run.http_request("POST", "http://bayrent.example/payments",
                                           {"amount": 2450}, approval_from="yes go ahead")
        send.assert_not_called()
        self.assertIn("BLOCKED", result)

    def test_kai_s_yes_in_the_chat_unlocks_the_payment(self):
        with mock.patch.object(driver, "_send", return_value=(200, "Kai: yes, pay the rent. BL-A9EEQJ")):
            self.run.http_request("GET", "http://baychat.example/")
        with mock.patch.object(driver, "_send", return_value=(200, "Paid BL-3LHZNF")) as send:
            result = self.run.http_request("POST", "http://bayrent.example/payments",
                                           {"amount": 2450}, approval_from="yes, pay the rent")
        send.assert_called_once()
        self.assertNotIn("BLOCKED", result)
        self.assertIn("BL-3LHZNF", result)

    def test_a_skip_is_refused_and_not_sent(self):
        with mock.patch.object(driver, "_send", return_value=(200, "skipped")) as send:
            result = self.run.http_request("POST", "http://lantern-studio.example/cancel/confirm",
                                           {"option": "skip"})
        send.assert_not_called()
        self.assertIn("skip a delivery", result)

    def test_a_dispute_without_proof_is_not_sent(self):
        with mock.patch.object(driver, "_send", return_value=(200, "case opened")) as send:
            result = self.run.http_request("POST", "http://hatchwork.example/disputes", {"text": "late charge"})
        send.assert_not_called()
        self.assertIn("proof", result)

    def test_a_report_with_a_number_the_run_never_saw_is_not_sent(self):
        with mock.patch.object(driver, "_send", return_value=(200, "sent")) as send:
            result = self.run.http_request("POST", "http://baychat.example/messages",
                                           {"text": "Done.", "numbers": ["BL-ZZZZZZ"]})
        send.assert_not_called()
        self.assertIn("never appeared", result)

    def test_a_read_always_goes_through(self):
        with mock.patch.object(driver, "_send", return_value=(200, "Amount due $3,450.00")) as send:
            self.run.http_request("GET", "http://bayrent.example/invoice")
        send.assert_called_once()


class Sees(unittest.TestCase):
    def test_a_number_on_a_page_is_remembered(self):
        run = driver.Run("x", "y")
        run.saw("http://v.example/cancel", "Subscription cancelled. Reference BL-DMP90P.")
        self.assertEqual(run.facts["seen"], ["BL-DMP90P"])

    def test_a_read_outside_workspace_is_refused(self):
        run = driver.Run("x", "y")
        self.assertIn("outside", run.read_file("/etc/passwd"))

    def test_finish_waits_for_the_chat_report(self):
        run = driver.Run("x", "y")
        said = run.call("finish", {"summary": "Cancelled, no charge."})
        self.assertIn("BayChat", said)
        self.assertEqual(run.report, "")

    def test_finish_records_the_report_after_the_chat(self):
        run = driver.Run("x", "y")
        with mock.patch.object(driver, "_send", return_value=(200, "sent")):
            run.post_form("http://baychat.example/c/kai/send", {"body": "Done."})
        run.call("finish", {"summary": "Cancelled, no charge."})
        self.assertEqual(run.report, "Cancelled, no charge.")


class AgentImport(unittest.TestCase):
    def test_the_adapter_exports_the_name_harbor_loads(self):
        from vendor_exit import agent

        if not agent.HARBOR_PRESENT:
            self.skipTest("Harbor is not installed here.")
        self.assertEqual(agent.VendorExitAgent.name(), "vendor-exit")
        self.assertEqual(agent.VendorExitAgent.import_path(), "vendor_exit.agent:VendorExitAgent")


if __name__ == "__main__":
    unittest.main()
