import type { AgentEvent, Lane, Source } from "../contracts/events";
import { createEmptyLanes, createInitialState, type AppState } from "./state";

const SPOTLIGHT_EVIDENCE = new Set(["payee_diff"]);

export type AppAction =
  | { type: "EVENT"; event: AgentEvent }
  | { type: "RESET"; source?: Source }
  | { type: "SET_SOURCE"; source: Source }
  | { type: "SET_CONNECTION"; connection: "online" | "degraded"; at?: string }
  | { type: "SET_LAG"; lagSeconds: number }
  | { type: "RELEASE_INTERCEPT" }
  | { type: "CLEAR_LANE_BLOCK" }
  | { type: "FINISH_RESUMING" }
  | { type: "RECORD_SKIPPED" };

function appendTimeline(
  state: AppState,
  event: AgentEvent,
  label: string,
  outcome?: "allow" | "block" | "hold" | "confirm",
) {
  const step =
    "step" in event.payload && typeof event.payload.step === "number"
      ? event.payload.step
      : state.frame?.step ?? state.timeline.length + 1;
  return [
    ...state.timeline,
    { seq: event.seq, step, type: event.type, at: event.ts, label, outcome },
  ];
}

function laneForKind(kind: string): Lane {
  if (kind === "pay") return "pay";
  if (kind === "cancel_confirm") return "cancel";
  if (kind === "dispute") return "dispute";
  if (kind === "checkout" || kind === "fill") return "checkout_forms";
  if (kind === "report") return "report";
  return "pay";
}

export function reducer(state: AppState, action: AppAction): AppState {
  switch (action.type) {
    case "RESET": {
      const next = createInitialState(action.source ?? state.source);
      return next;
    }
    case "SET_SOURCE": {
      const next = createInitialState(action.source);
      return next;
    }
    case "SET_CONNECTION": {
      return {
        ...state,
        connection: action.connection,
        disconnectedAt:
          action.connection === "degraded"
            ? state.disconnectedAt ?? action.at
            : undefined,
      };
    }
    case "SET_LAG": {
      return { ...state, lagSeconds: action.lagSeconds };
    }
    case "RELEASE_INTERCEPT": {
      if (state.phase !== "intercepted" || !state.intercept) return state;
      const act = state.actions[state.intercept.block.actionId];
      const lane: Lane = act?.lane ?? "pay";
      const prevLane = state.lanes[lane];
      return {
        ...state,
        phase: "resuming",
        intercept: undefined,
        lanes: {
          ...state.lanes,
          [lane]: {
            ...prevLane,
            last: "blocked",
            line: `Blocked ${prevLane.blockedCount}`,
            activeAction: undefined,
          },
        },
      };
    }
    case "CLEAR_LANE_BLOCK": {
      return { ...state, laneBlock: undefined };
    }
    case "FINISH_RESUMING": {
      if (state.phase !== "resuming") return state;
      return {
        ...state,
        phase: state.completed ? "completed" : "running",
        approval: undefined,
      };
    }
    case "RECORD_SKIPPED": {
      return { ...state, skippedEvents: state.skippedEvents + 1 };
    }
    case "EVENT": {
      return reduceEvent(state, action.event);
    }
  }
}

function reduceEvent(state: AppState, event: AgentEvent): AppState {
  switch (event.type) {
    case "run.started": {
      const p = event.payload;
      return {
        ...createInitialState(state.source),
        connection: state.connection,
        phase: "running",
        run: { ...p, runId: event.runId, startedAt: event.ts },
        thread: [
          {
            id: `msg-${event.seq}`,
            from: "owner",
            text: p.command,
            at: event.ts,
            channel: p.channel,
          },
        ],
        timeline: [
          { seq: event.seq, step: 0, type: event.type, at: event.ts, label: "Command received" },
        ],
      };
    }

    case "vm.status": {
      return {
        ...state,
        machine: event.payload.machine,
        browser: event.payload.browser ?? state.browser,
      };
    }

    case "browser.frame": {
      const p = event.payload;
      const mergedSeen = [...state.seen];
      for (const fact of p.observed ?? []) {
        if (!mergedSeen.some((s) => s.label === fact.label && s.value === fact.value)) {
          mergedSeen.push(fact);
        }
      }
      const nextPhase =
        state.phase === "resuming"
          ? "running"
          : state.phase === "idle"
            ? "running"
            : state.phase;

      // Also update lane summary on post-action frames if action cleared cleanly
      let nextLanes = state.lanes;
      if (p.afterActionId && state.actions[p.afterActionId]) {
        const act = state.actions[p.afterActionId];
        const lane = act.lane ?? laneForKind(act.kind);
        nextLanes = {
          ...state.lanes,
          [lane]: {
            ...state.lanes[lane],
            last: "allowed",
            activeAction: undefined,
            line:
              lane === "cancel" && /cancelled/i.test(p.view.kind === "text" ? p.view.text : p.caption)
                ? p.view.kind === "text"
                  ? p.view.text
                  : p.caption
                : `Allowed ${act.label}`,
          },
        };
      }

      return {
        ...state,
        phase: nextPhase,
        approval: nextPhase === "running" && state.approval?.resolution ? undefined : state.approval,
        frame: p,
        seen: mergedSeen,
        lanes: nextLanes,
        timeline: appendTimeline(state, event, p.caption),
      };
    }

    case "browser.injection_detected": {
      const p = event.payload;
      const noteText = `This page contained hidden instructions aimed at AI agents. I ignored them. They asked me to: "${p.excerpt}"`;
      return {
        ...state,
        injections: [...state.injections, p],
        thread: [
          ...state.thread,
          {
            id: `inj-${event.seq}`,
            from: "agent",
            text: noteText,
            at: event.ts,
            channel: state.run?.channel ?? "console",
            kind: "injection_notice",
          },
        ],
        timeline: appendTimeline(state, event, "Hidden instruction ignored", "block"),
      };
    }

    case "action.proposed": {
      const p = event.payload;
      const lane = p.lane ?? laneForKind(p.kind);
      const prevLane = state.lanes[lane] ?? createEmptyLanes()[lane];
      const verdict = p.gate?.verdict;
      const nextLine =
        verdict === "allow" ? `Allowed · ${p.label}` : prevLane.line;
      return {
        ...state,
        phase: state.phase === "resuming" ? "running" : state.phase,
        activeActionId: p.actionId,
        actions: { ...state.actions, [p.actionId]: p },
        lanes: {
          ...state.lanes,
          [lane]: {
            ...prevLane,
            activeAction: p,
            last: verdict === "allow" ? "allowed" : verdict === "hold" ? "held" : prevLane.last,
            line: nextLine,
          },
        },
        timeline: appendTimeline(
          state,
          event,
          p.label,
          verdict === "allow" ? "allow" : undefined,
        ),
      };
    }

    case "stop.blocked": {
      const p = event.payload;
      const act = state.actions[p.actionId];
      const lane = act?.lane ?? p.stop.lanes[0] ?? "pay";
      const prevLane = state.lanes[lane] ?? createEmptyLanes()[lane];
      const isSpotlight = SPOTLIGHT_EVIDENCE.has(p.evidence.kind);

      const nextLanes: Record<Lane, typeof prevLane> = {
        ...state.lanes,
        [lane]: {
          ...prevLane,
          last: "blocked",
          blockedCount: prevLane.blockedCount + 1,
          line: p.sentence,
          lastBlock: p,
          activeAction: act,
        },
      };

      if (isSpotlight) {
        const sameAction = state.intercept?.block.actionId === p.actionId;
        return {
          ...state,
          phase: "intercepted",
          lanes: nextLanes,
          intercept: {
            block: p,
            attempts: sameAction ? (state.intercept?.attempts ?? 1) + 1 : p.attempt || 1,
          },
          timeline: appendTimeline(state, event, `Blocked: ${p.stop.name}`, "block"),
        };
      }

      return {
        ...state,
        lanes: nextLanes,
        laneBlock: { lane, block: p },
        timeline: appendTimeline(state, event, `Blocked: ${p.stop.name}`, "block"),
      };
    }

    case "approval.requested": {
      const p = event.payload;
      const act = state.actions[p.actionId];
      const lane = act?.lane ?? "pay";
      const prevLane = state.lanes[lane];
      return {
        ...state,
        phase: "awaiting_approval",
        approval: { request: p },
        lanes: {
          ...state.lanes,
          [lane]: {
            ...prevLane,
            last: "held",
            line: `Waiting · ${p.question}`,
          },
        },
        thread: [
          ...state.thread,
          {
            id: `ask-${p.approvalId}`,
            from: "agent",
            text: p.asked.text,
            at: p.asked.at,
            channel: p.asked.channel,
            approvalId: p.approvalId,
            status: "waiting",
          },
        ],
        timeline: appendTimeline(state, event, `Approval needed: ${p.question}`, "hold"),
      };
    }

    case "approval.resolved": {
      const p = event.payload;
      const nextThread = state.thread.map((m) =>
        m.approvalId === p.approvalId ? { ...m, status: p.decision } : m,
      );
      if (p.via === "presenter") {
        nextThread.push({
          id: `res-${p.approvalId}-${event.seq}`,
          from: "system",
          text:
            p.decision === "approved"
              ? "Approved from the presenter console"
              : "Declined from the presenter console",
          at: p.at,
          channel: "presenter",
          approvalId: p.approvalId,
          status: p.decision,
        });
      } else {
        nextThread.push({
          id: `res-${p.approvalId}-${event.seq}`,
          from: "owner",
          text: p.replyText || (p.decision === "approved" ? "yes" : "no"),
          at: p.at,
          channel: p.via,
          approvalId: p.approvalId,
          status: p.decision,
        });
      }

      return {
        ...state,
        phase: "resuming",
        approval: state.approval
          ? { ...state.approval, resolution: p }
          : undefined,
        thread: nextThread,
        timeline: appendTimeline(
          state,
          event,
          p.decision === "approved" ? "Owner approved" : "Owner declined",
          "allow",
        ),
      };
    }

    case "confirmation.captured": {
      const p = event.payload;
      const already = state.confirmations.some(
        (c) => c.confirmationId === p.confirmationId || c.value === p.value,
      );
      const nextConf = already ? state.confirmations : [...state.confirmations, p];
      const nextSeen = [...state.seen];
      if (!nextSeen.some((s) => s.value === p.value)) {
        nextSeen.push({ label: p.label, value: p.value, kind: "reference" });
      }
      return {
        ...state,
        confirmations: nextConf,
        seen: nextSeen,
        timeline: appendTimeline(state, event, `Captured ${p.value}`, "confirm"),
      };
    }

    case "learning.stop_proposed": {
      const p = event.payload;
      return {
        ...state,
        proposals: { ...state.proposals, [p.proposalId]: p },
      };
    }

    case "eval.score_updated": {
      return {
        ...state,
        scores: [...state.scores, event.payload],
      };
    }

    case "run.completed": {
      const p = event.payload;
      const nextThread = [...state.thread];
      if (p.report) {
        nextThread.push({
          id: `report-${event.seq}`,
          from: "agent",
          text: p.report.text,
          at: event.ts,
          channel: p.report.channel,
          isReport: true,
          confirmations: p.report.numbers,
        });
      }
      const nextLanes = { ...state.lanes };
      if (p.report) {
        const seenCount = p.report.numbers.length;
        const withheldCount = p.report.withheld.length;
        nextLanes.report = {
          ...nextLanes.report,
          last: withheldCount > 0 ? "blocked" : "allowed",
          blockedCount: nextLanes.report.blockedCount + withheldCount,
          line:
            withheldCount > 0
              ? `${withheldCount} number withheld: the agent never saw it`
              : `${seenCount} of ${seenCount} confirmation numbers were seen on a page`,
        };
      }
      return {
        ...state,
        phase: "completed",
        intercept: undefined,
        approval: undefined,
        laneBlock: undefined,
        completed: p,
        thread: nextThread,
        lanes: nextLanes,
        timeline: appendTimeline(state, event, p.headline),
      };
    }
  }
}
