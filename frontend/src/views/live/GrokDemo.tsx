import { useLayoutEffect, useReducer, useRef } from "react";

const demoButton = "inline-flex min-h-[44px] items-center rounded-[2px] border border-rule px-4 py-2 text-[0.9375rem] font-medium text-ink cursor-pointer hover:bg-sunk disabled:opacity-40";

const STEPS = {
  intro: {
    heading: "Grok cancellation",
    detail: "Check vendor access, review the subscription, and verify its renewal status.",
    button: "Start run",
    event: "start",
    next: "request",
  },
  request: {
    heading: "Cancel a Grok subscription",
    detail: "Send the cancellation request to your agent.",
    button: "Request cancellation",
    event: "request",
    next: "blocked",
  },
  blocked: {
    heading: "Blocked by vendor allowlist",
    detail: "Cursor is disallowed. The agent stopped before contacting billing.",
    button: "Allow Cursor",
    event: "allow",
    next: "allowed",
  },
  allowed: {
    heading: "Cursor is allowed",
    detail: "Retry the request to look up the subscription.",
    button: "Find subscription",
    event: "find",
    next: "review",
  },
  review: {
    heading: "Review cancellation",
    detail: "Confirm whether to turn off renewal for the matched subscription.",
    button: "Confirm cancellation",
    event: "confirm",
    next: "completed",
  },
  completed: {
    heading: "Renewal is off",
    detail: "The subscription stays active through the end of the billing period.",
    button: "Continue to Hatchwork",
  },
} as const;

type DemoStep = keyof typeof STEPS;
type DemoEvent = (typeof STEPS)[Exclude<DemoStep, "completed">]["event"];

export function advanceGrokDemo(step: DemoStep, event: DemoEvent): DemoStep {
  const current = STEPS[step];
  return "event" in current && event === current.event ? current.next : step;
}

export function GrokDemo({
  onContinue,
  submitting,
  error,
}: {
  onContinue: () => void;
  submitting: boolean;
  error: string | null;
}) {
  const [step, dispatch] = useReducer(advanceGrokDemo, "intro");
  const heading = useRef<HTMLHeadingElement>(null);
  const current = STEPS[step];
  const allowed = step === "allowed" || step === "review" || step === "completed";

  useLayoutEffect(() => {
    if (step !== "intro") heading.current?.focus();
  }, [step]);

  return (
    <section aria-labelledby="demo-step" className="space-y-2 border-t border-hairline pt-5">
      <h2
        id="demo-step"
        ref={heading}
        tabIndex={-1}
        className={`text-[1rem] font-semibold ${step === "blocked" ? "text-blocked" : "text-ink"}`}
      >
        {current.heading}
      </h2>
      <p className="text-[0.875rem] text-ink-3">Training account · Billing simulated</p>
      <p className="text-[0.9375rem] text-ink-2">{current.detail}</p>

      {step !== "intro" && (
        <div className="border-y border-hairline py-2">
          <h3 className="text-[0.875rem] font-semibold text-ink">Vendor allowlist</h3>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="flex flex-wrap gap-x-3 text-[0.9375rem] text-ink-2">
              <span>Cursor (Grok)</span>
              <span className={allowed ? "font-semibold text-verified" : "font-semibold text-blocked"}>
                {allowed ? "Allowed" : "Disallowed"}
              </span>
            </p>
            {step === "blocked" && (
              <button
                type="button"
                className={demoButton}
                onClick={(event) => {
                  if (event.detail <= 1) dispatch("allow");
                }}
              >
                Allow Cursor
              </button>
            )}
          </div>
        </div>
      )}

      {step === "review" && (
        <dl className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-4 gap-y-1 text-[0.9375rem] text-ink-2">
          <dt>Plan</dt>
          <dd className="font-semibold text-ink">Cursor Pro Plus</dd>
          <dt>Account</dt>
          <dd className="break-all">demo@example.test</dd>
          <dt>Access ends</dt>
          <dd>At the end of the current billing period</dd>
        </dl>
      )}

      {step === "completed" && (
        <div className="space-y-1">
          <h3 className="text-[0.875rem] font-semibold text-ink">Run history</h3>
          <ol className="list-decimal space-y-1 pl-5 text-[0.875rem] text-ink-2">
            <li>Blocked the first request at the allowlist.</li>
            <li>Enabled Cursor (Grok) after owner approval.</li>
            <li>Matched the Cursor Pro Plus subscription.</li>
            <li>Approved cancellation at the end of the billing period.</li>
            <li>Verified renewal is disabled.</li>
          </ol>
        </div>
      )}

      {step !== "blocked" && (
        <button
          type="button"
          disabled={submitting}
          onClick={(event) => {
            if (event.detail > 1) return;
            if ("event" in current) dispatch(current.event);
            else onContinue();
          }}
          className={demoButton}
        >
          {submitting ? "Starting Hatchwork…" : current.button}
        </button>
      )}
      {error && (
        <p role="alert" className="break-words text-[0.9375rem] text-blocked">
          {error}
        </p>
      )}
    </section>
  );
}
