import { useEffect, useRef, useState, type FormEvent } from "react";

export function RunCleanup({
  busy, deleting, onDelete,
}: {
  busy: boolean;
  deleting: boolean;
  onDelete: (before: string) => Promise<number | undefined>;
}) {
  const [date, setDate] = useState("");
  const [review, setReview] = useState<string>();
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");
  const reviewHeading = useRef<HTMLHeadingElement>(null);
  const dateInput = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (review) reviewHeading.current?.focus();
  }, [review]);

  function reviewDate(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const cutoff = new Date(date);
    if (!Number.isFinite(cutoff.getTime()) || cutoff.getTime() > Date.now()) {
      setError("Choose a date and time in the past.");
      return;
    }
    setError("");
    setNotice("");
    setReview(cutoff.toISOString());
  }

  function closeReview() {
    setError("");
    setReview(undefined);
    requestAnimationFrame(() => dateInput.current?.focus());
  }

  async function confirm() {
    if (!review || busy) return;
    setError("");
    try {
      const deleted = await onDelete(review);
      if (deleted === undefined) return;
      closeReview();
      setNotice(deleted === 0 ? "No finished runs matched that date." : `Deleted ${deleted} ${deleted === 1 ? "run" : "runs"}.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not delete the runs. Try again.");
    }
  }

  return (
    <details className="mt-2 border-b border-hairline">
      <summary className="min-h-11 cursor-pointer py-2 text-sm font-semibold">Delete old runs</summary>
      <div className="space-y-3 pb-4 text-sm">
        <p className="text-ink-2">Remove finished runs, including their receipts and replay links, from your history.</p>
        <form onSubmit={reviewDate} hidden={Boolean(review)} className="space-y-2">
          <label htmlFor="cleanup-before" className="block font-semibold">Finished before (local time)</label>
          <input
            id="cleanup-before"
            ref={dateInput}
            type="datetime-local"
            required
            value={date}
            onChange={(event) => setDate(event.target.value)}
            className="block min-h-11 w-full min-w-0 rounded-[2px] border border-rule-strong bg-white px-2"
            disabled={busy}
          />
          <button className="agent-button" type="submit" disabled={busy || !date}>Review deletion</button>
        </form>
        {review && (
          <div className="space-y-2 border-l-2 border-blocked pl-3">
            <h3 ref={reviewHeading} tabIndex={-1} className="font-semibold">Permanently delete these runs?</h3>
            <p>Finished before {new Date(review).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" })}.</p>
            <div className="flex flex-wrap gap-2">
              <button type="button" className="agent-button text-blocked" onClick={() => void confirm()} disabled={busy}>
                {deleting ? "Deleting…" : "Delete finished runs"}
              </button>
              <button type="button" className="agent-button" disabled={busy} onClick={closeReview}>Cancel</button>
            </div>
          </div>
        )}
        {error && <p role="alert" className="text-blocked">{error}</p>}
        <p role="status" className={notice ? "" : "sr-only"}>{notice}</p>
      </div>
    </details>
  );
}
