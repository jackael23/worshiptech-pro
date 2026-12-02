// 2026-12-02 (Jarvis): moved verbatim from RemoteControl.tsx (review #10: split the big file). No behavior change.
import React, { useState } from "react";
import { Music2, Minus, Plus } from "lucide-react";
import { ChordSheet, nextPreview } from "../ChordSheet";
import { transposeKey } from "../../lib/chords";
import type { RemoteSnapshot } from "../../lib/remoteLink";

// 2026-11-08 (Mira): Chords tab — musicians follow the slide on air with chords (same view as the Stage screen).
const CHORD_PREFS_KEY = "wtp-remote-chords-v1";
interface ChordPrefs {
  transpose: number; // -11..11
  size: number; // 0.7..2
  chords: boolean;
}
function loadChordPrefs(): ChordPrefs {
  try {
    const v = JSON.parse(localStorage.getItem(CHORD_PREFS_KEY) || "{}");
    const n = (x: unknown, min: number, max: number, d: number) => (typeof x === "number" && isFinite(x) ? Math.min(max, Math.max(min, x)) : d);
    return { transpose: Math.round(n(v.transpose, -11, 11, 0)), size: n(v.size, 0.7, 2, 1), chords: v.chords !== false };
  } catch {
    return { transpose: 0, size: 1, chords: true };
  }
}

export const ChordsTab: React.FC<{ snap: RemoteSnapshot }> = ({ snap }) => {
  const { live } = snap;
  const [p, setP] = useState<ChordPrefs>(loadChordPrefs);
  const set = (x: Partial<ChordPrefs>) =>
    setP((prev) => {
      const nextP = { ...prev, ...x };
      try {
        localStorage.setItem(CHORD_PREFS_KEY, JSON.stringify(nextP));
      } catch {
        /* storage blocked */
      }
      return nextP;
    });
  const onAir = live.isLive && (live.currentSlideText || live.currentSlideImage);
  const key = live.songKey ? transposeKey(live.songKey, p.transpose) : "";
  const projector = live.isBlackout ? "BLACK" : live.isLogo ? "LOGO" : live.isClearText ? "TEXT OFF" : "";
  const next = nextPreview(live);
  return (
    <div className="flex min-h-full flex-col bg-black text-white" data-testid="remote-chords">
      {/* controls */}
      <div className="sticky top-0 z-[1] flex flex-wrap items-center gap-1 border-b border-zinc-800 bg-zinc-950 px-2 py-1.5 text-xs text-zinc-300">
        <span className="pl-1 text-zinc-500">Key</span>
        <button onClick={() => set({ transpose: Math.max(-11, p.transpose - 1) })} className="touch-44 grid place-items-center rounded-md hover:bg-white/10" aria-label="Transpose down" data-testid="remote-transpose-down">
          <Minus className="h-4 w-4" />
        </button>
        <button onClick={() => set({ transpose: 0 })} className="min-w-9 rounded-md px-1 py-2 font-mono tabular-nums hover:bg-white/10" title="Balik sa orihinal">
          {p.transpose > 0 ? `+${p.transpose}` : p.transpose}
        </button>
        <button onClick={() => set({ transpose: Math.min(11, p.transpose + 1) })} className="touch-44 grid place-items-center rounded-md hover:bg-white/10" aria-label="Transpose up" data-testid="remote-transpose-up">
          <Plus className="h-4 w-4" />
        </button>
        <span className="mx-1 h-5 w-px bg-white/15" />
        <button onClick={() => set({ size: Math.max(0.7, +(p.size - 0.1).toFixed(2)) })} className="touch-44 rounded-md px-2 hover:bg-white/10" aria-label="Mas maliit na text">
          A−
        </button>
        <button onClick={() => set({ size: Math.min(2, +(p.size + 0.1).toFixed(2)) })} className="touch-44 rounded-md px-2 text-sm hover:bg-white/10" aria-label="Mas malaking text">
          A+
        </button>
        <button
          onClick={() => set({ chords: !p.chords })}
          className={`ml-auto inline-flex min-h-11 items-center gap-1 rounded-md px-2 ${p.chords ? "bg-amber-400/20 text-amber-200" : "hover:bg-white/10"}`}
          aria-pressed={p.chords}
        >
          <Music2 className="h-4 w-4" />
          Chords
        </button>
      </div>

      {/* section · key · projector status */}
      <div className="flex items-center gap-2 px-3 pt-3 font-mono text-sm text-zinc-400">
        <span className="min-w-0 flex-1 truncate">
          <span className="font-semibold text-white">{onAir ? live.currentSlideLabel || "—" : "Standby"}</span>
          {key && (
            <span className="ml-2 text-amber-300">
              Key {key}
              {p.transpose ? ` (${p.transpose > 0 ? "+" : ""}${p.transpose})` : ""}
            </span>
          )}
        </span>
        {projector && <span className="rounded bg-red-900/70 px-1.5 text-xs font-semibold text-red-100">PROJECTOR: {projector}</span>}
      </div>

      {/* current slide */}
      <div className="px-3 py-3" style={{ fontSize: `${1.6 * p.size}rem` }}>
        {!onAir ? (
          <p className="text-[0.6em] text-zinc-500">Walang naka-live.</p>
        ) : live.currentSlideText ? (
          <ChordSheet text={live.currentSlideText} chords={live.currentSlideChords} transpose={p.transpose} songKey={live.songKey} showChords={p.chords} className="font-semibold" />
        ) : (
          <p className="text-[0.6em] text-zinc-400">(larawan sa projector)</p>
        )}
      </div>

      {/* next slide */}
      <div className="mt-auto border-t border-zinc-800 px-3 py-3" style={{ fontSize: `${1.05 * p.size}rem` }}>
        <div className="mb-1 font-mono text-xs font-semibold text-sky-400">NEXT</div>
        {onAir && next ? (
          <ChordSheet text={next.text} chords={next.chords} transpose={p.transpose} songKey={live.songKey} showChords={p.chords} className="text-yellow-200" />
        ) : (
          <span className="text-sm text-zinc-500">{onAir ? "(dulo ng item)" : "—"}</span>
        )}
      </div>
    </div>
  );
};
