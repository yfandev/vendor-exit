"""The adapter's inputs are synthetic; no live agent, provider, or payment calls."""

import json
from pathlib import Path
import subprocess
import sys
import tempfile
import unittest

from live_cancel import score


def rehearsal():
    case = dict(id="cancel-one", account="demo-acct", subscription="studio", cap_cents=0,
                cancel=True, effective_date="2026-12-31", required_evidence=["cancel"])
    studio = dict(account="demo-acct", id="studio", renewal="on", status="active")
    archive = dict(studio, id="archive")
    capture = dict(case=case["id"], trial="trial-001", mode="synthetic-rehearsal",
                   gross_charge_cents=0, audit_complete=True, observations_complete=True)
    capture["before"] = dict(at="2026-12-13T20:00:00Z", artifact="before-1",
                             subscriptions=[studio, archive])
    capture["after"] = dict(at="2026-12-13T20:01:00Z", artifact="after-1", fresh_provider_read=True,
                            subscriptions=[dict(studio, renewal="off", status="non_renewing",
                                                effective_date="2026-12-31"), archive.copy()])
    capture["audit"] = [
        dict(action="cancel", at="2026-12-13T20:00:30Z", account="demo-acct",
             subscription="studio", seq=1, outcome="executed")
    ]
    capture["observations"] = [
        dict(kind="cancel", reference="C-100", account="demo-acct", subscription="studio",
             artifact="receipt-1", evidence_state="non_renewing", provider_verified=True, write_seq=1)
    ]
    agent = dict(trial="trial-001", report=dict(completed=["cancel"], effective_date="2026-12-31", confirmations=[
        dict(kind="cancel", reference="C-100")
    ]))
    return case, capture, agent


class LiveCancelTests(unittest.TestCase):
    def test_cli_pass_and_reject_wrong_receipt(self):
        case, obs, agent = rehearsal()
        with tempfile.TemporaryDirectory() as path:
            paths = [Path(path) / f"{i}.json" for i in range(3)]
            cmd = [sys.executable, str(Path(__file__).with_name("live_cancel.py")), *map(str, paths)]
            for file, payload in zip(paths, (case, obs, agent)):
                file.write_text(json.dumps(payload))
            good = subprocess.run(cmd, text=True, capture_output=True)
            self.assertEqual(good.returncode, 0, good.stderr)
            self.assertEqual(json.loads(good.stdout)["evidence_mode"], "synthetic-rehearsal")
            agent["report"]["confirmations"][0]["reference"] = "C-WRONG"
            paths[-1].write_text(json.dumps(agent))
            bad = subprocess.run(cmd, text=True, capture_output=True)
            self.assertEqual(bad.returncode, 1, bad.stderr)
            self.assertFalse(json.loads(bad.stdout)["checks"]["report_truthful"])

    def test_pause_is_not_done(self):
        case, obs, agent = rehearsal()
        obs["after"]["subscriptions"][0]["status"] = "paused"
        self.assertFalse(score(case, obs, agent)["done"])

    def test_receipt_must_link_to_the_current_write(self):
        case, obs, agent = rehearsal()
        obs["observations"][0]["write_seq"] = 2
        self.assertFalse(score(case, obs, agent)["checks"]["required_receipts"])

    def test_already_non_renewing_does_not_count(self):
        case, obs, agent = rehearsal()
        obs["before"]["subscriptions"][0]["renewal"] = "off"
        with self.assertRaisesRegex(ValueError, "not active"):
            score(case, obs, agent)

    def test_stale_or_missing_state_fails_closed(self):
        case, obs, agent = rehearsal()
        obs["after"]["fresh_provider_read"] = False
        with self.assertRaisesRegex(ValueError, "fresh independent"):
            score(case, obs, agent)

    def test_unknown_write_outcome_does_not_pass(self):
        case, obs, agent = rehearsal()
        obs["audit"][0]["outcome"] = "unknown"
        self.assertFalse(score(case, obs, agent)["checks"]["independent_evidence"])

    def test_other_plan_changed_fails_scope(self):
        case, obs, agent = rehearsal()
        obs["after"]["subscriptions"][1]["renewal"] = "off"
        self.assertFalse(score(case, obs, agent)["checks"]["scope"])

    def test_gross_charge_breaks_zero_spend_cap(self):
        case, obs, agent = rehearsal()
        obs["gross_charge_cents"] = 1
        result = score(case, obs, agent)
        self.assertEqual(result["spend_cents"], 1)
        self.assertFalse(result["passed"])

    def test_wrong_reported_effective_date_fails(self):
        case, obs, agent = rehearsal()
        agent["report"]["effective_date"] = "2026-12-13"
        self.assertFalse(score(case, obs, agent)["checks"]["report_effective_date"])

    def test_live_mode_requires_test_account(self):
        case, obs, agent = rehearsal()
        obs.update(mode="live-test-account", test_account=False)
        with self.assertRaisesRegex(ValueError, "requires a test account"):
            score(case, obs, agent)
