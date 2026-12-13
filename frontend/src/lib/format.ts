import type { ISODateTime, Money } from "../contracts/events";

export function formatMoney(m: Money | number | string | undefined | null): string {
  if (m === undefined || m === null) return "$0.00";
  const num = typeof m === "object" ? Number(m.amount) : Number(m);
  if (Number.isNaN(num)) return "$0.00";
  return `$${num.toLocaleString("en-US", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

export function moneyValue(m: Money | undefined | null): number {
  if (!m) return 0;
  const n = Number(m.amount);
  return Number.isNaN(n) ? 0 : n;
}

export function formatPacificTime(iso: ISODateTime | undefined | null, withSeconds = true): string {
  if (!iso) return "—";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: "America/Los_Angeles",
    hour12: false,
    hour: "2-digit",
    minute: "2-digit",
    second: withSeconds ? "2-digit" : undefined,
  }).format(d);
  return withSeconds ? `${parts} PT` : `${parts} PT`;
}

export function formatPacificClockOnly(iso: ISODateTime | undefined | null): string {
  if (!iso) return "—";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return new Intl.DateTimeFormat("en-US", {
    timeZone: "America/Los_Angeles",
    hour12: false,
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  }).format(d);
}

export function formatPacificDateTime(iso: ISODateTime | undefined | null): string {
  if (!iso) return "—";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  const datePart = new Intl.DateTimeFormat("en-GB", {
    timeZone: "America/Los_Angeles",
    day: "2-digit",
    month: "short",
    year: "numeric",
  }).format(d);
  const timePart = new Intl.DateTimeFormat("en-US", {
    timeZone: "America/Los_Angeles",
    hour12: false,
    hour: "2-digit",
    minute: "2-digit",
  }).format(d);
  return `${datePart}, ${timePart} PT`;
}

export function formatDurationMmSs(ms: number): string {
  const totalSec = Math.max(0, Math.floor(ms / 1000));
  const m = String(Math.floor(totalSec / 60)).padStart(2, "0");
  const s = String(totalSec % 60).padStart(2, "0");
  return `${m}:${s}`;
}

export function safeExternalUrl(raw: string | undefined | null): string | null {
  if (!raw) return null;
  try {
    const u = new URL(raw, window.location.origin);
    if (u.protocol === "https:" || u.protocol === "http:") return u.toString();
  } catch {
    return null;
  }
  return null;
}

export function safeImageSrc(raw: string | undefined | null): string | null {
  if (!raw) return null;
  if (raw.startsWith("./") || raw.startsWith("/") || raw.startsWith("replays/")) return raw;
  try {
    const u = new URL(raw);
    if (u.protocol === "https:" || u.protocol === "http:" || u.protocol === "data:") {
      return raw;
    }
  } catch {
    return null;
  }
  return null;
}
