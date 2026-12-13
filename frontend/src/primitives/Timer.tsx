import { useEffect, useState } from "react";
import { formatDurationMmSs } from "../lib/format";

export function Timer({
  startedAt,
  running,
  frozenMs,
}: {
  startedAt?: string;
  running: boolean;
  frozenMs?: number;
}) {
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    if (!running || !startedAt) return;
    const id = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, [running, startedAt]);

  if (!startedAt && frozenMs === undefined) {
    return <span className="num text-[0.875rem] text-ink-3">00:00</span>;
  }

  const elapsed =
    frozenMs !== undefined
      ? frozenMs
      : startedAt
        ? Math.max(0, now - Date.parse(startedAt))
        : 0;

  return <span className="num text-[0.875rem] text-ink-2">{formatDurationMmSs(elapsed)}</span>;
}
