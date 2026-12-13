import { useEffect, useRef } from "react";
import { useApp } from "../state/context";

function isTypingTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  const tag = target.tagName.toLowerCase();
  return tag === "input" || tag === "textarea" || tag === "select" || target.isContentEditable;
}

export function usePresenterKeys() {
  const {
    state,
    tab,
    setTab,
    labAct,
    setLabAct,
    releaseHold,
    submitApproval,
    resetRun,
    switchSource,
    availability,
    receiptData,
    activeConfirmation,
    setActiveConfirmation,
    keySheetOpen,
    setKeySheetOpen,
    triggerPressureTest,
  } = useApp();

  const lastRRef = useRef(0);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      // B and . are deliberately unbound because presentation clickers send them for screen blanking.
      if (e.key === "b" || e.key === "B" || e.key === ".") return;
      if (isTypingTarget(e.target)) return;

      if (e.key === "?") {
        e.preventDefault();
        setKeySheetOpen(!keySheetOpen);
        return;
      }

      if (e.key === "Escape") {
        if (keySheetOpen) setKeySheetOpen(false);
        if (activeConfirmation) setActiveConfirmation(null);
        return;
      }

      if (e.shiftKey && (e.key === "f" || e.key === "F")) {
        e.preventDefault();
        if (!document.fullscreenElement) {
          document.documentElement.requestFullscreen?.().catch(() => {});
        } else {
          document.exitFullscreen?.().catch(() => {});
        }
        return;
      }

      if (e.metaKey || e.ctrlKey || e.altKey) return;

      if (e.key === "1") {
        setTab("live");
        return;
      }
      if (e.key === "2") {
        if (tab === "lab") {
          setLabAct(((labAct + 1) % 3) as 0 | 1 | 2);
        } else {
          setTab("lab");
        }
        return;
      }
      if (e.key === "3") {
        setTab("ledger");
        return;
      }
      if (e.key === "4") {
        setTab("receipt");
        return;
      }

      if (e.key === "s" || e.key === "S") {
        setTab("lab");
        setLabAct(2);
        return;
      }

      if (e.key === "d" || e.key === "D") {
        setTab("lab");
        setLabAct(0);
        return;
      }

      if (e.key === " " || e.key === "PageDown") {
        e.preventDefault();
        if (tab === "live" && state.phase === "intercepted") {
          releaseHold();
        }
        return;
      }

      if ((e.key === "y" || e.key === "Y") && state.phase === "awaiting_approval") {
        e.preventDefault();
        void submitApproval("approve", "presenter", "yes");
        return;
      }

      if ((e.key === "n" || e.key === "N") && state.phase === "awaiting_approval") {
        e.preventDefault();
        void submitApproval("decline", "presenter", "no");
        return;
      }

      if ((e.key === "o" || e.key === "O") && state.phase === "intercepted") {
        void triggerPressureTest();
        return;
      }

      if ((e.key === "e" || e.key === "E") && tab === "receipt") {
        const list = receiptData?.confirmations ?? state.confirmations;
        if (!list.length) return;
        if (!activeConfirmation) {
          setActiveConfirmation(list[0]);
        } else {
          const idx = list.findIndex((c) => c.value === activeConfirmation.value);
          setActiveConfirmation(list[(idx + 1) % list.length]);
        }
        return;
      }

      if ((e.key === "p" || e.key === "P") && tab === "receipt") {
        e.preventDefault();
        window.print();
        return;
      }

      if (e.key === "l" || e.key === "L") {
        const order: ("live" | "recorded" | "mirror")[] = ["live", "recorded", "mirror"];
        const idx = order.indexOf(state.source);
        for (let i = 1; i <= order.length; i += 1) {
          const cand = order[(idx + i) % order.length];
          if (availability[cand].available) {
            switchSource(cand);
            break;
          }
        }
        return;
      }

      if (e.key === "r" || e.key === "R") {
        if (state.source === "live") {
          const now = Date.now();
          if (now - lastRRef.current < 1000) {
            resetRun();
          }
          lastRRef.current = now;
        } else {
          resetRun();
        }
      }
    };

    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [
    activeConfirmation,
    availability,
    keySheetOpen,
    labAct,
    receiptData?.confirmations,
    releaseHold,
    resetRun,
    setActiveConfirmation,
    setKeySheetOpen,
    setLabAct,
    setTab,
    state.confirmations,
    state.phase,
    state.source,
    submitApproval,
    switchSource,
    tab,
    triggerPressureTest,
  ]);
}
