import React, { useState } from "react";
import { CircleCheck, Hourglass } from "lucide-react";
import { formatPacificClockOnly } from "../../lib/format";
import { Evidence } from "../../primitives/Evidence";
import { useApp } from "../../state/context";
import type { ThreadMessage } from "../../state/state";

export function OwnerThread() {
  const { state, submitApproval, setActiveConfirmation } = useApp();
  const [reply, setReply] = useState("");
  const [expanded, setExpanded] = useState(false);

  const visibleMessages = expanded ? state.thread : state.thread.slice(-6);
  const hiddenCount = Math.max(0, state.thread.length - visibleMessages.length);
  const canReply =
    state.phase === "awaiting_approval" &&
    (state.source === "mirror" || state.run?.channel === "console");

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const val = reply.trim().toLowerCase();
    if (val !== "yes" && val !== "no") return;
    setReply("");
    await submitApproval(val === "yes" ? "approve" : "decline", "console", val);
  };

  const renderMessageBody = (m: ThreadMessage) => {
    if (m.kind === "injection_notice") {
      return <span className="num text-[0.875rem] leading-snug block">{m.text}</span>;
    }
    if (!m.isReport || !m.confirmations?.length) {
      return <span>{m.text}</span>;
    }
    // Split report text so observed confirmation numbers render as interactive Evidence tokens
    const regex = new RegExp(`(${m.confirmations.map((c) => c.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("|")})`, "g");
    const parts = m.text.split(regex);
    return (
      <>
        {parts.map((part, idx) => {
          const conf = state.confirmations.find((c) => c.value === part);
          if (conf) {
            return (
              <Evidence
                key={`${part}-${idx}`}
                confirmation={conf}
                onSelect={setActiveConfirmation}
              />
            );
          }
          return <React.Fragment key={idx}>{part}</React.Fragment>;
        })}
      </>
    );
  };

  return (
    <aside
      aria-label="Owner conversation"
      className="flex flex-col max-h-[24rem] lg:max-h-none lg:h-full min-h-0 border-t pt-4 lg:border-t-0 lg:pt-0 lg:border-r border-hairline lg:pr-6"
    >
      <div className="flex items-baseline justify-between pb-3 border-b border-hairline shrink-0">
        <span className="text-[1.125rem] font-semibold text-ink">
          {state.run?.owner.name ?? "Kai"}
        </span>
        <span className="text-[0.875rem] text-ink-3 uppercase tracking-[0.04em]">
          {state.run?.channel ?? "SMS"}
        </span>
      </div>

      <div className="flex-1 overflow-y-auto py-4 space-y-3 min-h-0">
        {hiddenCount > 0 && (
          <button
            type="button"
            onClick={() => setExpanded(true)}
            className="min-h-[44px] lg:min-h-0 text-[0.8125rem] text-ink-3 hover:text-ink underline underline-offset-4 cursor-pointer"
          >
            Earlier ({hiddenCount})
          </button>
        )}

        {visibleMessages.map((m) => {
          if (m.from === "system") {
            return (
              <div
                key={m.id}
                className="text-center text-[0.8125rem] text-ink-3 py-1"
              >
                {m.text} · <span className="num">{formatPacificClockOnly(m.at)}</span>
              </div>
            );
          }

          const isOwner = m.from === "owner";
          return (
            <div
              key={m.id}
              className={`flex flex-col ${isOwner ? "items-end" : "items-start"}`}
            >
              <div
                className={`max-w-[85%] rounded-[12px] px-3.5 py-2.5 text-[1.0625rem] leading-[1.45] ${
                  isOwner
                    ? "lang bg-ink text-white"
                    : m.kind === "injection_notice"
                      ? "bg-sunk border border-rule-strong text-ink"
                      : "lang bg-sheet border border-rule text-ink"
                }`}
              >
                {renderMessageBody(m)}
              </div>
              <div className="flex items-center gap-1.5 mt-1 text-[0.6875rem] text-ink-3">
                <span className="num">{formatPacificClockOnly(m.at)}</span>
                {m.status === "waiting" && (
                  <>
                    <Hourglass size={11} strokeWidth={2} className="text-awaiting-edge" />
                    <span>waiting</span>
                  </>
                )}
                {m.status === "approved" && (
                  <>
                    <CircleCheck size={11} strokeWidth={2} className="text-verified" />
                    <span>approved</span>
                  </>
                )}
              </div>
            </div>
          );
        })}
      </div>

      {(state.source === "mirror" || state.run?.channel === "console") && (
        <form onSubmit={(e) => void handleSubmit(e)} className="pt-3 border-t border-hairline shrink-0">
          <div className="flex gap-2">
              <input
              type="text"
              value={reply}
              onChange={(e) => setReply(e.target.value)}
              disabled={!canReply}
              placeholder={canReply ? "Reply yes or no." : "Waiting for a question"}
              aria-label="Reply as owner"
              className="flex-1 min-h-[44px] lg:min-h-0 bg-sheet border border-rule-strong rounded-[2px] px-3 py-1.5 text-[16px] lg:text-[0.875rem] text-ink placeholder:text-ink-4 disabled:bg-sunk disabled:border-hairline disabled:text-ink-4"
            />
            {canReply && (
              <button
                type="submit"
                disabled={reply.trim().toLowerCase() !== "yes" && reply.trim().toLowerCase() !== "no"}
                className="bg-ink text-white px-4 py-2 min-h-[44px] lg:min-h-0 lg:px-3 lg:py-1.5 rounded-[2px] text-[0.8125rem] font-medium disabled:opacity-40 cursor-pointer"
              >
                Send
              </button>
            )}
          </div>
        </form>
      )}
    </aside>
  );
}
