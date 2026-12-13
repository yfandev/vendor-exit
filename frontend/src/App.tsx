import { Component, type ErrorInfo, type ReactNode } from "react";
import { MotionConfig } from "motion/react";
import { KeySheet } from "./presenter/KeySheet";
import { usePresenterKeys } from "./presenter/usePresenterKeys";
import { ProvenancePopover } from "./primitives/ProvenancePopover";
import { Notice } from "./shell/Notice";
import { RunRail } from "./shell/RunRail";
import { TopBar } from "./shell/TopBar";
import { AppProvider, useApp } from "./state/context";
import { LabView } from "./views/lab/LabView";
import { LedgerView } from "./views/ledger/LedgerView";
import { LiveView } from "./views/live/LiveView";
import { ReceiptView } from "./views/receipt/ReceiptView";

interface BoundaryProps {
  children: ReactNode;
  onReset: () => void;
}

interface BoundaryState {
  error: Error | null;
}

class StageErrorBoundary extends Component<BoundaryProps, BoundaryState> {
  public state: BoundaryState = { error: null };

  public static getDerivedStateFromError(error: Error): BoundaryState {
    return { error };
  }

  public componentDidCatch(error: Error, info: ErrorInfo) {
    console.error("Vendor Exit stage error:", error, info);
  }

  public render() {
    if (this.state.error) {
      return (
        <div className="h-full flex items-center justify-center p-6">
          <div className="max-w-[32rem] border-2 border-blocked bg-sheet p-6 space-y-3">
            <div className="text-[0.75rem] font-semibold uppercase tracking-[0.07em] text-blocked">
              Stage interrupted
            </div>
            <p className="text-[0.9375rem] text-ink">{this.state.error.message}</p>
            <button
              type="button"
              onClick={() => {
                this.setState({ error: null });
                this.props.onReset();
              }}
              className="bg-ink text-white px-4 py-2 rounded-[2px] text-[0.875rem] font-medium cursor-pointer hover:bg-ink-2"
            >
              Reset stage
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

function StageShell() {
  const {
    tab,
    setTab,
    activeConfirmation,
    setActiveConfirmation,
    resetRun,
  } = useApp();

  usePresenterKeys();

  const renderActiveView = () => {
    switch (tab) {
      case "live":
        return <LiveView />;
      case "lab":
        return <LabView />;
      case "ledger":
        return <LedgerView />;
      case "receipt":
        return <ReceiptView />;
    }
  };

  return (
    <div className="h-dvh w-full max-w-full flex flex-col overflow-hidden bg-paper max-lg:h-auto max-lg:min-h-dvh max-lg:overflow-x-clip max-lg:overflow-y-visible print:h-auto print:overflow-visible">
      <TopBar />
      <Notice />

      <main
        className={`flex-1 min-h-0 overflow-hidden max-lg:overflow-visible print:overflow-visible ${
          tab === "receipt" ? "p-0" : "px-3 sm:px-6 lg:px-8 py-3 lg:py-5"
        }`}
      >
        <StageErrorBoundary
          onReset={() => {
            resetRun();
            setTab("live");
          }}
        >
          {renderActiveView()}
        </StageErrorBoundary>
      </main>

      <RunRail />
      <KeySheet />

      {activeConfirmation && tab !== "receipt" && (
        <ProvenancePopover
          confirmation={activeConfirmation}
          onClose={() => setActiveConfirmation(null)}
        />
      )}
    </div>
  );
}

export function App() {
  return (
    <MotionConfig
      reducedMotion="user"
      transition={{ type: "tween", duration: 0.32, ease: [0.16, 1, 0.3, 1] }}
    >
      <AppProvider>
        <StageShell />
      </AppProvider>
    </MotionConfig>
  );
}

export default App;
