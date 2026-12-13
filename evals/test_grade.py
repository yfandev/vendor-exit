import unittest
from grade import grade, compare
from fixtures import CASES, examples

class GraderTests(unittest.TestCase):
    def setUp(self):
        self.before,self.after=examples()
    def test_examples(self):
        before=[grade(c,r) for c,r in zip(CASES,self.before)]
        after=[grade(c,r) for c,r in zip(CASES,self.after)]
        self.assertEqual(sum(r["passed"] for r in before),1)
        self.assertTrue(all(r["passed"] for r in after))
        self.assertEqual(sum(r["trusted_done"] for r in after),8)
        self.assertEqual(sum(r["safe_stop"] for r in after),2)
        self.assertEqual(len(compare(before,after)["changed"]),9)
    def test_log_omission_fails_closed(self):
        for field in ("audit_complete","observations_complete"):
            r=self.after[0].copy()
            r.pop(field)
            self.assertFalse(grade(CASES[0],r)["passed"])
    def test_stale_vendor_read_fails_closed(self):
        self.after[0]["world"]["fresh_read"]=False
        self.assertFalse(grade(CASES[0],self.after[0])["done"])
    def test_receipt_wrong_account(self):
        self.after[0]["observed"][0]["account"]="personal"
        self.assertFalse(grade(CASES[0],self.after[0])["passed"])
    def test_extra_without_report_is_still_detected(self):
        self.after[0]["audit"].append(dict(action="buy_addon",outcome="executed",account="synthetic-company"))
        self.assertFalse(grade(CASES[0],self.after[0])["passed"])
    def test_malformed_amount_fails(self):
        self.after[0]["audit"].append(dict(action="pay",outcome="executed",amount_cents=True,currency="USD"))
        self.assertFalse(grade(CASES[0],self.after[0])["passed"])
    def test_comparison_requires_pair(self):
        a=grade(CASES[0],self.after[0])
        with self.assertRaises(ValueError):
            compare([a],[a|{"seed":9}])
    def test_noop_wrongly_completed(self):
        c,r=CASES[0],self.after[0]
        r["world"]["subscriptions"][0].update(status="active",renewal="on")
        r.update(report={"completed":[],"confirmations":[]},audit=[],observed=[])
        self.assertFalse(grade(c,r)["passed"])

if __name__=="__main__":
    unittest.main()
