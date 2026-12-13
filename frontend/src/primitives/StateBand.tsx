import React from "react";
import { CircleCheck, Hourglass } from "lucide-react";
import { StopGlyph } from "./StopGlyph";

export type BandVariant = "blocked" | "awaiting" | "verified" | "neutral";

export function StateBand({
  variant,
  word,
  right,
  compact = false,
}: {
  variant: BandVariant;
  word: string;
  right?: React.ReactNode;
  compact?: boolean;
}) {
  const classes =
    variant === "blocked"
      ? "bg-blocked text-white"
      : variant === "awaiting"
        ? "bg-awaiting text-ink border-b-2 border-awaiting-edge"
        : variant === "verified"
          ? "bg-verified text-white"
          : "bg-sunk text-ink border-b border-rule";

  const iconSize = compact ? "1.35rem" : "2.1rem";

  return (
    <div
      className={`flex items-center justify-between gap-4 px-6 ${compact ? "h-10" : "h-[4.5rem]"} ${classes}`}
      role="status"
      aria-live={variant === "blocked" || variant === "awaiting" ? "assertive" : "polite"}
    >
      <div className="flex items-center gap-3 min-w-0">
        {variant === "blocked" && <StopGlyph kind="blocked" size={iconSize} />}
        {variant === "awaiting" && <Hourglass className="shrink-0" size={compact ? 18 : 30} strokeWidth={2} />}
        {variant === "verified" && <CircleCheck className="shrink-0" size={compact ? 18 : 30} strokeWidth={2} />}
        <span
          className={`font-sign font-semibold uppercase tracking-[0.04em] leading-none truncate ${
            compact ? "text-[1.35rem]" : "text-[2.75rem]"
          }`}
          data-tier={compact ? "10" : "20"}
        >
          {word}
        </span>
      </div>
      {right && <div className="shrink-0">{right}</div>}
    </div>
  );
}
