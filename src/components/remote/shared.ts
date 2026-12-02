// 2026-12-02 (Jarvis): moved verbatim from RemoteControl.tsx (review #10: split the big file). No behavior change.
import type { RemoteCmd, RemoteSnapshot } from "../../lib/remoteLink";

export const buzz = () => {
  try {
    navigator.vibrate?.(12);
  } catch {
    /* not supported */
  }
};

export type Tab = "live" | "schedule" | "library" | "chords" | "notes" | "alert";
// 2026-11-16: tab list (bottom pill + title in the top bar)
export const TABS = [
  ["live", "Live"],
  ["schedule", "Schedule"],
  ["library", "Library"],
  ["chords", "Chords"],
  ["notes", "Notes"],
  ["alert", "Alert"],
] as const;
export const liveStateText = (live: RemoteSnapshot["live"]) =>
  live.isBlackout ? "Black" : live.isLogo ? "Logo" : live.isClearText ? "Text off" : live.isLive ? "On air" : "Standby";

// ---------------------------------------------------------------- tabs
export interface TabProps {
  snap: RemoteSnapshot;
  cmd: (c: RemoteCmd) => void;
  disabled: boolean;
}
