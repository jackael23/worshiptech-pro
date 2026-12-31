// 2026-12-02 (Jarvis): moved verbatim from RemoteControl.tsx (review #10: split the big file). No behavior change.
import React, { useState } from "react";
import { Megaphone } from "lucide-react";
import { StageView } from "../StageScreen";
import type { TabProps } from "./shared";
import { STAGE_PRESETS } from "../../lib/stagePresets";

// 2026-11-15 (Mira): Alert tab = Projector (nursery ticker, congregation) or Stage (announcement for the musicians)
export const AlertTab: React.FC<TabProps> = (props) => {
  const [target, setTarget] = useState<"projector" | "stage">("projector");
  return (
    <div className="mx-auto max-w-xl space-y-3 p-3">
      <div className="grid grid-cols-2 gap-1 rounded-xl bg-surface-3 p-1" role="tablist" aria-label="Where to show it">
        {(
          [
            ["projector", "Projector", "congregation"],
            ["stage", "Stage", "musicians"],
          ] as const
        ).map(([id, label, sub]) => (
          <button
            key={id}
            role="tab"
            aria-selected={target === id}
            onClick={() => setTarget(id)}
            className={`flex h-12 flex-col items-center justify-center rounded-lg text-sm font-semibold leading-tight ${target === id ? "bg-surface text-accent-text shadow-sm" : "text-fg-muted"}`}
            data-testid={`remote-alert-${id}`}
          >
            {label}
            <span className="text-xs font-normal opacity-80">{sub}</span>
          </button>
        ))}
      </div>
      {target === "projector" ? <ProjectorAlert {...props} /> : <StageAlert {...props} />}
    </div>
  );
};

const ProjectorAlert: React.FC<TabProps> = ({ snap, cmd, disabled }) => {
  const { live } = snap;
  const [text, setText] = useState(live.nurseryAlertText || "");
  return (
    <div className="space-y-3">
      <div className={live.nurseryAlertActive ? "notice-warn" : "notice-info"} role="status">
        {live.nurseryAlertActive ? (
          <>
            <b>On screen:</b> {live.nurseryAlertText}
          </>
        ) : (
          "No alert on the screen."
        )}
      </div>
      <label htmlFor="remote-alert" className="eyebrow block">
        Alert / message ticker
      </label>
      <textarea
        id="remote-alert"
        value={text}
        maxLength={200}
        rows={3}
        onChange={(e) => setText(e.target.value)}
        placeholder="e.g. Nursery: Parent #104, please come to the Nursery"
        className="input min-h-24 w-full py-2 text-base"
      />
      <div className="grid grid-cols-2 gap-2">
        <button disabled={disabled || !text.trim()} onClick={() => cmd({ type: "alert", text: text.trim(), show: true })} className="btn btn-primary h-14 rounded-xl text-sm">
          {live.nurseryAlertActive ? "Update alert" : "Send alert"}
        </button>
        <button disabled={disabled || !live.nurseryAlertActive} onClick={() => cmd({ type: "alert", text: "", show: false })} className="btn btn-danger h-14 rounded-xl text-sm">
          Hide alert
        </button>
      </div>
    </div>
  );
};

const STAGE_PREVIEW_PREFS = { transpose: 0, size: 1, chords: true };

/** 2026-11-15 (Mira): announcement shown only on the Stage screen (TV of the musicians). */
const StageAlert: React.FC<TabProps> = ({ snap, cmd, disabled }) => {
  const { live } = snap;
  const [text, setText] = useState("");
  const [blink, setBlink] = useState(true);
  const clock = new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
  const t = text.trim();
  return (
    <div className="space-y-3">
      <div className="relative aspect-video w-full overflow-hidden rounded-xl ring-1 ring-line" data-testid="remote-stage-preview">
        <StageView state={live} prefs={STAGE_PREVIEW_PREFS} clock={clock} draft={text} />
      </div>
      <div className={live.stageMessageActive ? "notice-warn" : "notice-info"} role="status">
        {live.stageMessageActive ? (
          <>
            <b>On Stage:</b> {live.stageMessageText}
          </>
        ) : (
          "No announcement on the Stage screen."
        )}
      </div>
      <label htmlFor="remote-stage-msg" className="eyebrow block">
        Message to the musicians
      </label>
      <input
        id="remote-stage-msg"
        type="text"
        value={text}
        maxLength={200}
        onChange={(e) => setText(e.target.value)}
        placeholder="e.g. Repeat the chorus"
        className="input h-12 w-full text-base"
      />
      <div className="grid grid-cols-2 gap-2">
        {STAGE_PRESETS.map((p) => (
          <button key={p} onClick={() => setText(p)} aria-pressed={text === p} className={`btn h-12 rounded-xl text-sm ${text === p ? "bg-accent-soft text-accent-text ring-1 ring-accent/60" : "btn-secondary"}`}>
            {p}
          </button>
        ))}
      </div>
      <label className="flex cursor-pointer items-center gap-2 text-sm text-fg-muted">
        <input type="checkbox" checked={blink} onChange={() => setBlink((b) => !b)} className="h-4 w-4 accent-[var(--c-accent)]" />
        Flash when it first shows
      </label>
      <div className="grid grid-cols-[2fr_1fr] gap-2">
        <button disabled={disabled || !t} onClick={() => cmd({ type: "stage-msg", text: t, show: true, blink })} className="btn btn-primary h-14 rounded-xl text-sm" data-testid="remote-stage-send">
          <Megaphone className="h-4 w-4" />
          {live.stageMessageActive ? "Update Stage" : "Send to Stage"}
        </button>
        <button disabled={disabled || !live.stageMessageActive} onClick={() => cmd({ type: "stage-msg", text: "", show: false, blink: false })} className="btn btn-danger h-14 rounded-xl text-sm">
          Hide
        </button>
      </div>
    </div>
  );
};

// ---------------------------------------------------------------- 2026-11-17 (Jarvis): menu · Gawing screen · Background
