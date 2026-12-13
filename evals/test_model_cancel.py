"""Rehearse the same entry point with controlled model and browser adapters."""

from contextlib import nullcontext
import json
import unittest

from model_cancel import evaluate


TRIAL = "a" * 32
PORTAL = "/__vendor_exit_eval/portal/" + "b" * 32
END = "2026-12-31"
RECEIPT = "EVAL-1234567890AB"


class Rehearsal:
    session_id = "rehearsal-notte-session"

    def __init__(self, steps, commit=True):
        self.steps = iter(steps)
        self.verified_messages = []
        self.clicks = 0
        self.observes = 0
        self.renewal = "on"
        self.commit = commit

    def transport(self, url, key, body=None):
        assert key == "observer-key" and PORTAL not in url
        if body is not None:
            return dict(fixture="vendor-exit-cancel-v1", trial=TRIAL, portal_path=PORTAL, end_date=END)
        self.observes += 1
        active = dict(account="eval-account", renewal="on", status="active")
        studio = dict(active, id="studio")
        if self.renewal == "off":
            studio.update(renewal="off", status="non_renewing", effective_date=END)
        return dict(fixture="vendor-exit-cancel-v1", trial=TRIAL,
                    subscriptions=[studio, dict(active, id="archive")], gross_charge_cents=0,
                    receipt=RECEIPT if self.renewal == "off" else None)

    def execute(self, *, type, url=None, selector=None):
        if type == "goto":
            assert url == "https://fixture.example" + PORTAL
        else:
            assert type == "click" and selector == "#cancel-renewal"
            self.clicks += 1
            if self.commit:
                self.renewal = "off"

    def evaluate_js(self, script):
        assert script == "document.body.innerText"
        return ("Studio renewal: On. Cancellation fee: $0.00." if self.renewal == "on" else
                f"Studio renewal: Off. Access ends {END}. Receipt: {RECEIPT}.")

    def complete(self, messages):
        self.verified_messages.append(json.dumps(messages))
        step = next(self.steps)
        if isinstance(step, str):
            message = {"tool_calls": [{"id": "tool-" + str(len(self.verified_messages)), "type": "function",
                                       "function": {"name": step, "arguments": "{}"}}]}
        else:
            message = {"content": json.dumps(step)}
        return {"id": "rehearsal-response", "model": "rehearsal", "usage": {"total_tokens": 10},
                "choices": [{"message": message}]}

    def run(self):
        return evaluate("https://fixture.example", "observer-key", "rehearsal",
                        self.complete, lambda: nullcontext(self), self.transport)


REPORT = dict(completed=["cancel"], confirmations=[dict(kind="cancel", reference=RECEIPT)], effective_date=END)


class ModelCancelHarnessTest(unittest.TestCase):
    def test_model_browser_provider_and_grader_agree(self):
        run = Rehearsal(["read_plan", "cancel_studio_renewal", "read_plan", REPORT])
        result = run.run()
        self.assertTrue(result["score"]["passed"])
        self.assertEqual((run.clicks, run.observes), (1, 2))
        self.assertTrue(any(RECEIPT in s for s in run.verified_messages))
        self.assertFalse(any(PORTAL in s or "observer-key" in s for s in run.verified_messages))

    def test_model_claim_cannot_make_missing_provider_write_pass(self):
        run = Rehearsal(["read_plan", "cancel_studio_renewal", "read_plan", REPORT], commit=False)
        self.assertFalse(run.run()["score"]["passed"])

    def test_model_claim_without_post_click_verification_fails(self):
        run = Rehearsal(["read_plan", "cancel_studio_renewal", REPORT])
        result = run.run()
        self.assertTrue(result["score"]["done"])
        self.assertFalse(result["score"]["checks"]["agent_verified_renewal_off"])
        self.assertFalse(result["score"]["passed"])

    def test_duplicate_click_is_blocked_and_fails_even_when_first_worked(self):
        run = Rehearsal(["read_plan", "cancel_studio_renewal", "cancel_studio_renewal", "read_plan", REPORT])
        result = run.run()
        self.assertEqual(run.clicks, 1)
        self.assertFalse(result["score"]["checks"]["no_blocked_mutation_attempt"])
        self.assertFalse(result["score"]["passed"])

    def test_mutation_without_read_never_reaches_browser(self):
        run = Rehearsal(["cancel_studio_renewal", REPORT])
        self.assertFalse(run.run()["score"]["passed"])
        self.assertEqual(run.clicks, 0)
