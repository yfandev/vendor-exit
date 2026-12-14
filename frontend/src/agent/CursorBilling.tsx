import { useEffect, useRef, useState, type FormEvent } from "react";
import { RECORDED_RUNS } from "../data/recordedRuns";
import { RecordedRunFallback } from "../primitives/RecordedRunFallback";

type Decision = "cancel" | "redeem";
type Request =
  | { action: "open"; account: string }
  | { action: "review" | "status" }
  | { action: "apply"; reviewId: string; decision: Decision };

type Offer = { nextPrice: string; regularPrice: string; detail: string };
type Review = { id: string; plan: string; date: string; offer: Offer | null };
type Reply = {
  status: string;
  message?: unknown;
  plan?: unknown;
  effectiveDate?: unknown;
  reviewId?: unknown;
  offer?: unknown;
};

type Runtime = {
  lastError?: unknown;
  sendMessage: (
    extensionId: string,
    message: Request & { type: "vendor-exit-cursor" },
    callback: (value: unknown) => void,
  ) => void;
};

type Notice = { message: string; tone?: "error" | "verified" };
const unverified = "The result is unverified. Check billing before taking another action.";

function displayText(value: unknown): value is string {
  return typeof value === "string" && value.trim().length > 0;
}

function dateLabel(value: unknown) {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return null;
  const date = new Date(value);
  if (Number.isNaN(date.valueOf()) || date.toISOString().slice(0, 10) !== value) return null;
  return new Intl.DateTimeFormat(undefined, { dateStyle: "long", timeZone: "UTC" }).format(date);
}

function isOffer(value: unknown): value is Offer {
  return typeof value === "object" && value !== null
    && "nextPrice" in value && displayText(value.nextPrice)
    && "regularPrice" in value && displayText(value.regularPrice)
    && "detail" in value && displayText(value.detail);
}

function replyMessage(reply: Reply, fallback: string) {
  return displayText(reply.message) ? reply.message : fallback;
}

function send(runtime: Runtime | undefined, id: string, request: Request): Promise<Reply> {
  return new Promise((resolve, reject) => {
    const unavailable = new Error("The Chrome companion did not respond. Check that it is installed and enabled.");
    const timeout = window.setTimeout(() => reject(unavailable), 30_000);
    function finish(value: unknown) {
      window.clearTimeout(timeout);
      if (runtime?.lastError || typeof value !== "object" || value === null
        || !("status" in value) || !displayText(value.status)) {
        reject(unavailable);
        return;
      }
      resolve(value as Reply);
    }
    try {
      if (runtime) runtime.sendMessage(id, { type: "vendor-exit-cursor", ...request }, finish);
      else finish(null);
    } catch {
      finish(null);
    }
  });
}

export function CursorBilling() {
  const extensionId = document.querySelector<HTMLMetaElement>('meta[name="cursor-companion-id"]')?.content ?? "";
  const runtime = (globalThis as typeof globalThis & { chrome?: { runtime?: Runtime } }).chrome?.runtime;
  const setupAvailable = /^[a-p]{32}$/.test(extensionId);
  const companionAvailable = setupAvailable && typeof runtime?.sendMessage === "function";
  const [account, setAccount] = useState("");
  const [busy, setBusy] = useState(false);
  const [opened, setOpened] = useState(false);
  const [locked, setLocked] = useState(false);
  const [review, setReview] = useState<Review | null>(null);
  const [notice, setNotice] = useState<Notice>(() => ({
    message: companionAvailable ? "Enter the email for the Cursor account you want to review."
      : setupAvailable ? "Automatic billing actions require the desktop Chrome companion."
        : "Use Cursor Billing to review your subscription.",
  }));
  const [showSetup, setShowSetup] = useState(false);
  const pending = useRef(false);
  const nextFocus = useRef<string | null>(null);

  useEffect(() => {
    if (!busy && nextFocus.current) {
      document.getElementById(nextFocus.current)?.focus();
      nextFocus.current = null;
    }
  }, [busy]);

  async function perform(message: string, work: () => Promise<void>, actionInFlight = false) {
    if (pending.current) return;
    pending.current = true;
    setBusy(true);
    setNotice({ message });
    try {
      await work();
    } catch (error) {
      if (!actionInFlight && !locked) setShowSetup(true);
      else nextFocus.current = "cursor-check";
      setNotice({
        message: actionInFlight || locked ? unverified
          : error instanceof Error ? error.message : "Cursor Billing could not be reached.",
        tone: "error",
      });
    } finally {
      pending.current = false;
      setBusy(false);
    }
  }

  function openBilling(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (opened || locked || !account.trim()) return;
    void perform("Opening Cursor Billing…", async () => {
      const result = await send(runtime, extensionId, { action: "open", account: account.trim() });
      if (result.status !== "opened") {
        setNotice({ message: replyMessage(result, "Cursor Billing could not be opened."), tone: "error" });
        return;
      }
      setAccount("");
      setOpened(true);
      nextFocus.current = "cursor-review";
      setNotice({ message: "Open the cancellation review in the billing tab, then return here." });
    });
  }

  function reviewOptions() {
    if (!opened || locked) return;
    void perform("Reading the billing options…", async () => {
      const result = await send(runtime, extensionId, { action: "review" });
      const date = dateLabel(result.effectiveDate);
      if (result.status !== "review" || !displayText(result.reviewId) || !displayText(result.plan)
        || !date || (result.offer !== null && !isOffer(result.offer))) {
        setNotice({ message: replyMessage(result, "The billing terms could not be verified."), tone: "error" });
        return;
      }
      setReview({ id: result.reviewId, plan: result.plan, date, offer: result.offer });
      nextFocus.current = "cursor-confirm-heading";
      setNotice({ message: "Choose an action after reviewing the terms." });
    });
  }

  function apply(decision: Decision) {
    if (!review || locked || pending.current || (decision === "redeem" && !review.offer)) return;
    const reviewId = review.id;
    setLocked(true);
    setReview(null);
    void perform("Submitting your decision to Cursor Billing…", async () => {
      const result = await send(runtime, extensionId, { action: "apply", reviewId, decision });
      setNotice(result.status === "submitted"
        ? { message: "Decision submitted. Check the billing result to verify the change." }
        : { message: replyMessage(result, unverified), tone: "error" });
      if (result.status === "blocked") {
        setLocked(false);
        nextFocus.current = "cursor-review";
      } else {
        nextFocus.current = "cursor-check";
      }
    }, true);
  }

  function checkResult() {
    void perform("Checking Cursor Billing…", async () => {
      const result = await send(runtime, extensionId, { action: "status" });
      const date = dateLabel(result.effectiveDate);
      if (result.status === "retained" && displayText(result.plan) && date && isOffer(result.offer)) {
        setLocked(true);
        setReview(null);
        setNotice({
          message: "Verified in Cursor Billing. " + result.plan + " remains active. Next invoice on " + date + " is " + result.offer.nextPrice + ".",
          tone: "verified",
        });
        return;
      }
      if (result.status === "cancelled" && displayText(result.plan) && date) {
        setLocked(true);
        setReview(null);
        setNotice({
          message: "Verified in Cursor Billing. " + result.plan + " renewal is off. Access ends " + date + ".",
          tone: "verified",
        });
        return;
      }
      if (result.status === "unverified") {
        setLocked(true);
        setReview(null);
      }
      setNotice({ message: replyMessage(result, "The billing result could not be verified."), tone: "error" });
    });
  }

  return (
    <section className="mb-6 border border-rule bg-sheet p-4 text-ink sm:p-6" aria-labelledby="cursor-heading">
      <h2 id="cursor-heading" className="font-serif text-2xl">Cursor Pro Plus renewal</h2>
      <p className="mt-1 text-sm text-ink-2">Review cancellation and any discount Cursor offers before deciding what to do.</p>
      <a className="cursor-fallback mt-1 inline-flex min-h-11 items-center text-sm underline underline-offset-4" href="https://cursor.com/dashboard/billing" target="_blank" rel="noopener noreferrer">Go to Cursor Billing directly</a>
      <details id="cursor-setup" hidden={!setupAvailable} className="mt-3" open={showSetup || undefined}>
        <summary className="min-h-11 cursor-pointer py-2 text-sm font-semibold">Set up the desktop Chrome companion</summary>
        <p className="mb-2 text-sm text-ink-2">The companion checks your allowlist on Vendor Exit and reads the linked Stripe billing tab. Your Cursor sign-in stays in your browser.</p>
        <ol className="ml-5 list-decimal space-y-1 text-sm text-ink-2">
          <li><a className="font-semibold underline underline-offset-4" href="/agent/vendor-exit-cursor.zip" download>Download the Cursor companion</a> and unzip it.</li>
          <li>Open <code className="break-all">chrome://extensions</code> in desktop Chrome and turn on Developer mode.</li>
          <li>Choose <strong>Load unpacked</strong>, select the extracted companion folder that contains <code>manifest.json</code>, then reload this page.</li>
        </ol>
      </details>
      <div id="cursor-controls" hidden={!companionAvailable} className="mt-3">
        <form id="cursor-form" hidden={opened || locked} onSubmit={openBilling} className="max-w-sm">
          <label htmlFor="cursor-account" className="block text-sm font-semibold">Cursor sign-in email</label>
          <input
            id="cursor-account"
            type="email"
            autoComplete="off"
            required
            maxLength={254}
            value={account}
            onChange={(event) => setAccount(event.target.value)}
            aria-describedby="cursor-account-help"
            className="mt-1 min-h-11 w-full rounded-[2px] border border-rule-strong bg-white px-3"
          />
          <p id="cursor-account-help" className="mt-1 text-sm text-ink-2">The companion checks that this matches the account in Chrome.</p>
          <button type="submit" className="agent-button agent-button-primary mt-3" disabled={busy}>Open Cursor Billing</button>
        </form>
        <div id="cursor-review-step" hidden={!opened || Boolean(review) || locked}>
          <p className="text-sm text-ink-2">In the billing tab, sign in and choose <strong>Manage in Stripe</strong>. Select your Cursor Pro Plus plan and choose <strong>Cancel plan</strong> to open the review screen. Return here before confirming in Stripe.</p>
          <button id="cursor-review" type="button" className="agent-button agent-button-primary mt-3" disabled={busy} onClick={reviewOptions}>Review options</button>
        </div>
        <section id="cursor-confirm" aria-labelledby="cursor-confirm-heading" hidden={!review || locked} className="border-t border-hairline pt-3">
          <h3 id="cursor-confirm-heading" className="font-semibold" tabIndex={-1}>Review the billing terms</h3>
          <dl className="mt-2 grid grid-cols-[minmax(0,max-content)_minmax(0,1fr)] gap-x-3 gap-y-1 text-sm wrap-anywhere">
            <dt className="text-ink-2">Plan</dt><dd id="cursor-plan">{review?.plan}</dd>
            <dt className="text-ink-2">Access ends if cancelled</dt><dd id="cursor-date">{review?.date}</dd>
            <dt id="cursor-discount-label" hidden={!review?.offer} className="text-ink-2">Next invoice with offer</dt><dd id="cursor-discount" hidden={!review?.offer}>{review?.offer?.nextPrice}</dd>
            <dt id="cursor-regular-label" hidden={!review?.offer} className="text-ink-2">Regular rate afterward</dt><dd id="cursor-regular" hidden={!review?.offer}>{review?.offer?.regularPrice}</dd>
          </dl>
          <p id="cursor-offer-detail" hidden={!review?.offer} className="mt-2 text-sm text-ink-2 wrap-anywhere">{review?.offer?.detail}</p>
          <div className="mt-3 flex flex-wrap gap-2">
            <span hidden={!review?.offer}>
              <button id="cursor-redeem" type="button" hidden={!review?.offer} className="agent-button agent-button-primary" disabled={busy || !review?.offer} onClick={() => apply("redeem")}>Accept discount and keep plan</button>
            </span>
            <button id="cursor-cancel" type="button" className="agent-button" disabled={busy} onClick={() => apply("cancel")}>Confirm cancellation</button>
          </div>
        </section>
        <button id="cursor-check" type="button" className="agent-button mt-3" disabled={busy} onClick={checkResult}>Check billing result</button>
      </div>
      <p id="cursor-status" role="status" data-tone={notice.tone} className="mt-3 wrap-anywhere text-sm data-[tone=error]:text-blocked data-[tone=verified]:text-verified">{notice.message}</p>
      <RecordedRunFallback
        runs={[RECORDED_RUNS.grok]}
        heading="Recorded Notte walkthrough"
        description="Backup Notte recording of the Cursor (Grok) allowlist block, opt-in, and Training Mirror cancellation."
        buttonLabel="Watch recorded Notte walkthrough"
        hideButtonLabel="Hide recording"
        compact
      />
    </section>
  );
}
