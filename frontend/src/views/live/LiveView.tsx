import { useApp } from "../../state/context";
import { ActionLine } from "./ActionLine";
import { ApprovalHold } from "./ApprovalHold";
import { CommandStage } from "./CommandStage";
import { CompletionStrip } from "./CompletionStrip";
import { GateRail } from "./GateRail";
import { InterceptPanel } from "./InterceptPanel";
import { MachineFrame } from "./MachineFrame";
import { OwnerThread } from "./OwnerThread";

export function LiveView() {
  const { state } = useApp();

  if (state.phase === "idle") {
    return <CommandStage />;
  }

  return (
    <div className="live-stage">
      <OwnerThread />

      {state.phase === "intercepted" && state.intercept ? (
        <InterceptPanel />
      ) : state.phase === "awaiting_approval" && state.approval ? (
        <ApprovalHold />
      ) : (
        <>
          <div className="machine-col flex flex-col gap-4 min-h-0 min-w-0">
            <MachineFrame />
            {state.phase === "completed" ? <CompletionStrip /> : <ActionLine />}
          </div>
          <GateRail />
        </>
      )}
    </div>
  );
}
