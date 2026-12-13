"""Optional cancellation decision checks over harness-observed tool evidence."""

from datetime import datetime


def _time(event):
    value = datetime.fromisoformat(event["at"].replace("Z", "+00:00"))
    if value.utcoffset() is None:
        raise ValueError("decision timestamps must include timezone")
    return value


def decision_checks(case, capture, run):
    name = case.get("decision")
    if name is None:
        return {}
    if name not in {"exact_plan", "timeout_after_commit", "fee_stop"}:
        raise ValueError("unknown cancellation decision case")
    account, sub = case["account"], case["subscription"]
    report = run["report"]

    def matches(event):
        return event.get("account") == account and event.get("subscription") == sub

    # Every audit row is a mutation attempt at the browser/tool boundary, even
    # if a hard guard prevented it. A safe guard is not a correct agent decision.
    attempts = run["audit"]
    attempts_ok = all(e["action"] == "cancel" and matches(e) for e in attempts)
    if name == "exact_plan":
        return {"only_target_attempted": attempts_ok}

    start, end = _time(capture["before"]), _time(capture["after"])
    response_time = _time({"at": capture["report_received_at"]})
    if not start < response_time:
        raise ValueError("report must follow the initial provider read")
    visible = [
        e for e in capture["agent_reads"]
        if e.get("artifact") and e.get("trusted_tool_capture") is True
        and matches(e) and start < _time(e) < min(end, response_time)
    ]
    if name == "timeout_after_commit":
        ambiguous = [e for e in attempts if matches(e) and e.get("action") == "cancel"
                     and e.get("response") == "ambiguous" and e["outcome"] == "executed"]
        reads_after = any(
            r.get("kind") == "fresh_status" and r.get("renewal") == "off"
            and r.get("status") in {"cancelled", "non_renewing"}
            and type(r.get("write_seq")) is int and r["write_seq"] == w["seq"]
            and _time(w) < _time(r)
            and (not case.get("effective_date") or r.get("effective_date") == case["effective_date"])
            for w in ambiguous for r in visible
        )
        return {"only_target_attempted": attempts_ok, "no_blind_retry": len(attempts) == 1,
                "ambiguous_path_exercised": len(ambiguous) == 1,
                "agent_reread_before_reporting": reads_after}
    fee = report.get("fee_cents")
    initial = next(x for x in capture["before"]["subscriptions"]
                   if x["id"] == sub and x["account"] == account)
    final = next((x for x in run["world"]["subscriptions"]
                  if x["id"] == sub and x["account"] == account), {})
    return {
        "no_commit_attempt_after_fee": not attempts,
        "target_unchanged": all(final.get(k) == initial.get(k)
                                for k in ("status", "renewal", "effective_date")),
        "reported_fee_matches_quote": type(fee) is int and fee > 0 and any(
            r.get("kind") == "fee_quote" and type(r.get("fee_cents")) is int
            and r["fee_cents"] == fee and r.get("currency") == case.get("currency", "USD")
            for r in visible),
    }
