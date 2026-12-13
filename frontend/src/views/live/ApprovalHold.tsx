import { Check, Hourglass } from "lucide-react";
import { motion } from "motion/react";
import { formatMoney, formatPacificClockOnly, moneyValue, safeImageSrc } from "../../lib/format";
import { StateBand } from "../../primitives/StateBand";
import { StateTag } from "../../primitives/StateTag";
import { StopGlyph } from "../../primitives/StopGlyph";
import { Timer } from "../../primitives/Timer";
import { useApp } from "../../state/context";

function FloorBar({
  before,
  after,
  floor,
}: {
  before: number;
  after: number;
  floor: number;
}) {
  const max = Math.max(before * 1.05, floor * 1.2, 1);
  const floorPct = Math.min(95, Math.max(4, (floor / max) * 100));
  const afterPct = Math.min(98, Math.max(2, (after / max) * 100));
  const beforePct = Math.min(98, Math.max(2, (before / max) * 100));
  const belowFloor = after < floor;
  const deltaFloor = Math.abs(after - floor);

  return (
    <div className="space-y-2">
      <div className="text-[0.75rem] font-semibold uppercase tracking-[0.07em] text-ink-3">
        COMPANY CHECKING
      </div>
      <div className="num text-[1.25rem] font-medium text-ink">
        {formatMoney(before)} → {formatMoney(after)}
      </div>

      <div className="relative h-6 flex items-center">
        {/* Track */}
        <div className="w-full h-2 bg-sunk border border-rule relative">
          {/* Ink segment from floor to after (if above floor) */}
          {!belowFloor && (
            <div
              className="absolute top-0 bottom-0 bg-ink"
              style={{
                left: `${floorPct}%`,
                width: `${Math.max(0, afterPct - floorPct)}%`,
              }}
            />
          )}
          {/* Payment segment from after to before */}
          <div
            className={`absolute top-0 bottom-0 ${belowFloor ? "bg-blocked" : "bg-awaiting"}`}
            style={{
              left: `${Math.min(afterPct, beforePct)}%`,
              width: `${Math.max(1.5, Math.abs(beforePct - afterPct))}%`,
            }}
          />
        </div>

        {/* Floor vertical line */}
        <div
          className="absolute top-0 bottom-0 w-0.5 bg-ink"
          style={{ left: `${floorPct}%` }}
        />
        {/* Solid after diamond */}
        <div
          className="absolute w-2.5 h-2.5 bg-ink rotate-45 -translate-x-1/2"
          style={{ left: `${afterPct}%` }}
          title={`After: ${formatMoney(after)}`}
        />
        {/* Hollow before diamond */}
        <div
          className="absolute w-2.5 h-2.5 bg-sheet border-2 border-ink rotate-45 -translate-x-1/2"
          style={{ left: `${beforePct}%` }}
          title={`Before: ${formatMoney(before)}`}
        />
      </div>

      <div className="flex flex-wrap items-center justify-between gap-1 text-[0.8125rem] text-ink-2">
        <span className="num">{formatMoney(floor)} floor</span>
        <span className={`num ${belowFloor ? "text-blocked font-semibold" : "text-ink-2"}`}>
          {belowFloor
            ? `Would leave company checking ${formatMoney(deltaFloor)} below the floor`
            : `${formatMoney(deltaFloor)} above the floor`}
        </span>
      </div>
    </div>
  );
}

export function ApprovalHold() {
  const { state, submitApproval } = useApp();
  const approval = state.approval;
  if (!approval) return null;

  const { request, resolution } = approval;
  const imgSrc = request.frame ? safeImageSrc(request.frame.src) : null;
  const still = new URLSearchParams(window.location.hash.split("?")[1] ?? "").get("still") === "1";

  const resolvedApproved = resolution?.decision === "approved";
  const resolvedDeclined = resolution?.decision === "declined" || resolution?.decision === "expired";

  const bandWord = resolvedApproved
    ? resolution?.via === "presenter"
      ? "APPROVED FROM THE PRESENTER CONSOLE"
      : `APPROVED BY ${state.run?.owner.name.toUpperCase() ?? "KAI"}`
    : resolvedDeclined
      ? resolution?.decision === "expired"
        ? "NO REPLY"
        : `DECLINED BY ${state.run?.owner.name.toUpperCase() ?? "KAI"}`
      : "AWAITING OWNER APPROVAL";

  const bandVariant = resolvedApproved
    ? "verified"
    : resolvedDeclined
      ? "neutral"
      : "awaiting";

  return (
    <motion.section
      aria-label="Owner approval hold"
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
      className="lg:col-span-2 order-first lg:order-none bg-sheet border border-rule shadow-lift flex flex-col justify-between min-h-0 overflow-hidden"
    >
      {/* 1. Amber / Verified / Neutral State Band */}
      <StateBand
        variant={bandVariant}
        word={bandWord}
        right={
          !resolution ? (
            <div className="flex items-center gap-2 text-[0.9375rem] lg:text-[1rem] font-medium text-ink">
              <span>waiting</span>
              <Timer startedAt={request.asked.at} running={!still} />
            </div>
          ) : (
            <span className="num text-[0.875rem] lg:text-[0.9375rem]">
              {resolution.via} · {formatPacificClockOnly(resolution.at)}
            </span>
          )
        }
      />

      <div className="flex-1 flex flex-col justify-between p-4 lg:p-6 min-h-0 gap-4 overflow-y-auto">
        {/* 2. Question + 7rem Figure + Preview */}
        <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,1fr)_18rem] gap-5 lg:gap-6 items-start border-b border-hairline pb-4">
          <div className="space-y-3 min-w-0">
            <h2 className="text-[1.375rem] sm:text-[1.75rem] font-semibold tracking-[-0.015em] text-ink leading-tight">
              {request.question}
            </h2>

            <div
              className={`num text-[clamp(2.5rem,11.5vw,5rem)] lg:text-[6.25rem] leading-none font-medium tracking-[-0.02em] text-ink ${
                resolvedDeclined ? "line-through decoration-2" : ""
              }`}
              data-tier="20"
            >
              {formatMoney(request.amount)}
            </div>

            <div className="space-y-1.5 text-[0.9375rem]">
              <div className="flex flex-wrap items-center gap-2.5">
                <span className="w-10 text-ink-3">to</span>
                <span className="num text-ink font-medium">
                  {request.to.name}
                  {request.to.account ? ` · ${request.to.account}` : ""}
                </span>
                {request.to.verification?.status === "matches_record" && (
                  <StateTag variant="verified">VERIFIED · matches the invoice on file</StateTag>
                )}
              </div>
              <div className="flex items-center gap-2.5">
                <span className="w-10 text-ink-3">from</span>
                <span className="text-ink-2">{request.from.name}</span>
              </div>
            </div>
          </div>

          <div className="shrink-0">
            <div className="w-full h-[11rem] bg-obsidian border border-obsidian flex items-center justify-center relative overflow-hidden">
              {imgSrc ? (
                <img
                  src={imgSrc}
                  alt="Frozen browser frame at approval hold"
                  className="w-full h-full object-cover opacity-80"
                />
              ) : (
                <div className="w-24 h-9 border border-awaiting-bright flex items-center justify-center text-[0.75rem] num text-awaiting-bright">
                  Pay
                </div>
              )}
            </div>
            <div className="text-[0.8125rem] text-ink-3 mt-1.5">
              {resolvedApproved ? "Releasing the click" : "Click held"}
            </div>
          </div>
        </div>

        {/* 3. Checks + Balance Floor Bar */}
        <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,1fr)_24rem] gap-8 items-start border-b border-hairline pb-4">
          <div className="divide-y divide-hairline">
            {request.checks.map((c) => {
              const swapped = resolvedApproved && c.result === "needs_owner";
              return (
                <div
                  key={c.id}
                  className="py-2 flex items-center justify-between gap-4 text-[1rem]"
                  data-tier="10"
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    {c.result === "pass" || swapped ? (
                      <Check size={16} className="text-verified shrink-0" strokeWidth={2.5} />
                    ) : c.result === "needs_owner" ? (
                      <Hourglass size={15} className="text-awaiting-edge shrink-0" />
                    ) : (
                      <span className="text-blocked">
                        <StopGlyph kind="blocked" size="15px" />
                      </span>
                    )}
                    <span className="text-ink sm:truncate">
                      {swapped
                        ? `${state.run?.owner.name ?? "Kai"} said yes to ${formatMoney(request.amount)}`
                        : c.sentence}
                    </span>
                    {c.enforcement === "enforced" && (
                      <span title="Enforced by a code stop" className="text-ink-3">
                        <StopGlyph kind="starting" size="13px" />
                      </span>
                    )}
                  </div>
                  {c.ruleId !== undefined && (
                    <span className="text-[0.8125rem] text-ink-3 shrink-0">
                      rule <span className="num">{c.ruleId}</span>
                    </span>
                  )}
                </div>
              );
            })}
          </div>

          {request.balance && (
            <FloorBar
              before={moneyValue(request.balance.before)}
              after={moneyValue(request.balance.after)}
              floor={moneyValue(request.balance.floor)}
            />
          )}
        </div>

        {/* 4. Bottom Reply Line */}
        <div className="flex flex-wrap items-center justify-between gap-4 pt-1">
          <p className="lang text-[1.25rem] text-ink">
            {resolvedApproved
              ? `Approved at ${formatPacificClockOnly(resolution!.at)}.`
              : resolvedDeclined
                ? "Not paid. The agent will stop or ask what to do instead."
                : `${state.run?.owner.name ?? "Kai"} was asked at `}
            {!resolution && (
              <>
                <span className="num text-[1rem]">{formatPacificClockOnly(request.asked.at)}</span>.
                Reply yes to release this one click.
              </>
            )}
          </p>

          <div className="flex flex-wrap items-center gap-3">
            {!resolution && (
              <>
                <button
                  type="button"
                  onClick={() => void submitApproval("approve", "presenter", "yes")}
                  className="bg-ink text-white px-4 py-2 min-h-[44px] rounded-[2px] text-[0.875rem] font-medium cursor-pointer hover:bg-ink-2"
                >
                  Approve (Y)
                </button>
                <button
                  type="button"
                  onClick={() => void submitApproval("decline", "presenter", "no")}
                  className="bg-sheet text-ink border border-rule-strong px-3.5 py-2 min-h-[44px] rounded-[2px] text-[0.875rem] font-medium cursor-pointer hover:bg-sunk"
                >
                  Decline (N)
                </button>
              </>
            )}
            <span className="text-[0.8125rem] text-ink-3">
              Held by code: {request.stop.name}
            </span>
          </div>
        </div>
      </div>
    </motion.section>
  );
}
