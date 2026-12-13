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

  const iconSize = compact ? "1.25rem" : "1.65rem";

  return (
    <div
      className={`flex flex-wrap lg:flex-nowrap items-center justify-between gap-x-4 gap-y-1 px-4 lg:px-6 ${
        compact ? "min-h-10 py-1.5 lg:py-0 lg:h-10" : "min-h-[3.5rem] py-2.5 lg:py-0 lg:h-[4.5rem]"
      } ${classes}`}
      role="status"
      aria-live={variant === "blocked" || variant === "awaiting" ? "assertive" : "polite"}
    >
      <div className="flex items-center gap-2.5 sm:gap-3 min-w-0">
        {variant === "blocked" && (
          <span className="shrink-0">
            <StopGlyph kind="blocked" size={iconSize} />
          </span>
        )}
        {variant === "awaiting" && (
          <Hourglass className="shrink-0" size={compact ? 18 : 26} strokeWidth={2} />
        )}
        {variant === "verified" && (
          <CircleCheck className="shrink-0" size={compact ? 18 : 26} strokeWidth={2} />
        )}
        <span
          className={`font-sign font-semibold uppercase tracking-[0.04em] leading-none ${
            compact
              ? "text-[1.15rem] sm:text-[1.35rem]"
              : "text-[1.45rem] sm:text-[2rem] lg:text-[2.75rem]"
          }`}
          data-tier={compact ? "10" : "20"}
        >
          {word}
        </span>
      </div>
      {right && <div className="min-w-0 lg:shrink-0">{right}</div>}
    </div>
  );
}
