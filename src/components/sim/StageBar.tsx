// 2026-12-02 (Jarvis): moved verbatim from WorkflowCanvasSimulator.tsx (review #10, Phase 1: JSX only).
// No behavior change: state and handlers stay in the Simulator and come in as props.
import React from "react";
import { Megaphone, Bell } from "lucide-react";
import { LiveState } from "../../types";
import { STAGE_PRESETS, STAGE_MSG_MAX } from "../../lib/stagePresets";

export interface StageBarProps {
  customAlertInput: string;
  setCustomAlertInput: React.Dispatch<React.SetStateAction<string>>;
  liveState: LiveState;
  handleSendNurseryAlert: () => void;
  stageMsgInput: string;
  setStageMsgInput: React.Dispatch<React.SetStateAction<string>>;
  setPreviewOutputMode: React.Dispatch<React.SetStateAction<"main" | "foldback" | "ndi">>;
  sendStageMessage: (text: string, blink: boolean) => void;
  stageMsgBlink: boolean;
  hideStageMessage: () => void;
  toggleStageBlink: () => void;
  stageCount: number;
}

export const StageBar: React.FC<StageBarProps> = ({
  customAlertInput,
  setCustomAlertInput,
  liveState,
  handleSendNurseryAlert,
  stageMsgInput,
  setStageMsgInput,
  setPreviewOutputMode,
  sendStageMessage,
  stageMsgBlink,
  hideStageMessage,
  toggleStageBlink,
  stageCount,
}) => (
  <div className="space-y-2">
    <div className="msg-bar" data-testid="nursery-bar">
      <Bell className="h-4 w-4 shrink-0 text-accent-text" aria-hidden />
      <input
        id="sim-alert"
        type="text"
        value={customAlertInput}
        onChange={(e) => setCustomAlertInput(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Enter" && !liveState.nurseryAlertActive) {
            e.preventDefault();
            handleSendNurseryAlert();
          }
        }}
        placeholder="Nursery alert — Parent #104…"
        aria-label="Nursery alert / message ticker (lalabas sa projector)"
        className="msg-bar-input"
      />
      <button
        onClick={handleSendNurseryAlert}
        disabled={!customAlertInput && !liveState.nurseryAlertActive}
        className={`btn h-8 shrink-0 px-3 text-xs ${liveState.nurseryAlertActive ? "btn-danger" : "btn-secondary"}`}
        title="Ipakita sa projector bilang ticker"
      >
        {liveState.nurseryAlertActive ? "Hide alert" : "Send"}
      </button>
    </div>

    {/* 2026-11-15 (Mira): Stage announcement — Stage screen only, never on the projector */}
    <div className="group/stage" data-testid="stage-announce">
      <div className="msg-bar">
        <Megaphone className="h-4 w-4 shrink-0 text-accent-text" aria-hidden />
        <input
          id="stage-msg"
          type="text"
          value={stageMsgInput}
          maxLength={STAGE_MSG_MAX}
          onChange={(e) => setStageMsgInput(e.target.value)}
          onFocus={() => setPreviewOutputMode("foldback")}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault();
              sendStageMessage(stageMsgInput, stageMsgBlink);
            }
          }}
          placeholder="Stage announcement — Ulitin ang chorus…"
          aria-label="Stage announcement (musicians lang, wala sa projector)"
          className="msg-bar-input"
        />
        {liveState.stageMessageActive && (
          <button onClick={hideStageMessage} className="btn btn-ghost h-8 shrink-0 px-2.5 text-xs" data-testid="stage-hide">
            Hide
          </button>
        )}
        <button
          onClick={() => sendStageMessage(stageMsgInput, stageMsgBlink)}
          disabled={!stageMsgInput.trim()}
          className="btn btn-primary h-8 shrink-0 px-3.5 text-xs font-bold"
          title="Ipakita sa Stage screen (musicians lang)"
          data-testid="stage-send"
        >
          {liveState.stageMessageActive ? "Update" : "Send"}
        </button>
      </div>
      {/* presets + blink: only while the Stage bar has focus (mousedown keeps the focus in the input) */}
      <div className="mt-1.5 hidden flex-wrap items-center gap-1 group-focus-within/stage:flex" data-testid="stage-presets">
        {STAGE_PRESETS.map((p) => (
          <button
            key={p}
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => {
              setStageMsgInput(p);
              setPreviewOutputMode("foldback");
            }}
            aria-pressed={stageMsgInput === p}
            className={`btn h-7 px-2 text-xs ${stageMsgInput === p ? "bg-accent-soft text-accent-text ring-1 ring-accent/60" : "btn-ghost text-fg-muted"}`}
          >
            {p}
          </button>
        ))}
        <label className="ml-auto inline-flex cursor-pointer items-center gap-1.5 px-1 text-xs text-fg-muted" onMouseDown={(e) => e.preventDefault()}>
          <input type="checkbox" checked={stageMsgBlink} onChange={toggleStageBlink} className="h-3.5 w-3.5 accent-[var(--c-accent)]" />
          Kumislap
        </label>
      </div>
      {(liveState.stageMessageActive || !stageCount) && (
        <p className={`mt-1.5 flex items-center gap-1.5 px-1 text-xs ${liveState.stageMessageActive ? "text-warn-text" : "text-fg-subtle"}`} role="status">
          <span className={`h-1.5 w-1.5 shrink-0 rounded-full ${liveState.stageMessageActive ? "bg-warn" : "bg-fg-subtle"}`} />
          <span className="truncate">
            {liveState.stageMessageActive ? `Nasa Stage: "${liveState.stageMessageText}"` : "Walang announcement sa Stage"}
            {!stageCount && " · walang nakabukas na Stage screen"}
          </span>
        </p>
      )}
    </div>
  </div>
);
