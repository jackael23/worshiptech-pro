// 2026-12-02 (Jarvis): moved verbatim from RemoteControl.tsx (review #10: split the big file). No behavior change.
import React, { useCallback, useEffect, useRef, useState } from "react";
import { LogOut, Image as ImageIcon, Music2, Minus, Plus, X, MonitorUp, Maximize2 } from "lucide-react";
import { LiveMainScreen } from "../LiveScreen";
import { StageView, StagePrefs, loadStagePrefs, STAGE_PREFS_KEY } from "../StageScreen";
import type { RemoteSnapshot } from "../../lib/remoteLink";

export type ScreenKind = "main" | "stage";
const SCREEN_KEY = "wtp-remote-screen";
export const readScreen = (): ScreenKind | null => {
  try {
    const v = sessionStorage.getItem(SCREEN_KEY);
    return v === "main" || v === "stage" ? v : null;
  } catch {
    return null;
  }
};
export const writeScreen = (k: ScreenKind | null) => {
  try {
    if (k) sessionStorage.setItem(SCREEN_KEY, k);
    else sessionStorage.removeItem(SCREEN_KEY);
  } catch {
    /* storage blocked — works until reload */
  }
};
// Fullscreen needs a tap (browser rule) and is missing on iPhone Safari: both fail quietly, the screen still fills the page.
export const enterFullscreen = () => {
  const el = document.documentElement;
  if (!document.fullscreenElement && el.requestFullscreen) el.requestFullscreen().catch(() => {});
};
export const leaveFullscreen = () => {
  if (document.fullscreenElement && document.exitFullscreen) document.exitFullscreen().catch(() => {});
};

export const MenuSheet: React.FC<{
  onClose: () => void;
  onScreen: (k: ScreenKind) => void;
  laptopOn: boolean;
  onOpenOnLaptop: (k: ScreenKind) => void;
  onBackground: () => void;
  onDisconnect: () => void;
}> = ({ onClose, onScreen, laptopOn, onOpenOnLaptop, onBackground, onDisconnect }) => (
  <div className="fixed inset-0 z-40 flex flex-col justify-end bg-black/60" onClick={onClose} role="dialog" aria-modal="true" aria-label="Menu" data-testid="remote-menu-sheet">
    <div className="space-y-4 rounded-t-2xl border-t border-line bg-surface px-4 pb-[max(1rem,env(safe-area-inset-bottom))] pt-4" onClick={(e) => e.stopPropagation()}>
      {/* 2026-11-22 (Mira): open the windows on the LAPTOP's projector / musicians' TV (Jack) */}
      <div>
        <div className="eyebrow mb-1.5">Buksan sa laptop</div>
        <div className="grid grid-cols-2 gap-2">
          <button onClick={() => onOpenOnLaptop("main")} disabled={!laptopOn} className="btn btn-primary h-14 rounded-xl text-sm" data-testid="remote-open-main">
            <MonitorUp className="h-4 w-4" />
            Projector
          </button>
          <button onClick={() => onOpenOnLaptop("stage")} disabled={!laptopOn} className="btn btn-primary h-14 rounded-xl text-sm" data-testid="remote-open-stage">
            <Music2 className="h-4 w-4" />
            Stage monitor
          </button>
        </div>
        <p className="mt-1.5 text-xs text-fg-subtle">Bubukas sa projector at TV ng musicians na nakakabit sa laptop. Kung hindi bumukas: sa laptop, payagan ang pop-ups para sa site na ito.</p>
      </div>
      <div>
        <div className="eyebrow mb-1.5">Gawing screen ang device na ito</div>
        <div className="grid grid-cols-2 gap-2">
          <button onClick={() => onScreen("main")} className="btn btn-secondary h-14 rounded-xl text-sm" data-testid="remote-screen-main">
            <MonitorUp className="h-4 w-4" />
            Projector (lyrics)
          </button>
          <button onClick={() => onScreen("stage")} className="btn btn-secondary h-14 rounded-xl text-sm" data-testid="remote-screen-stage">
            <Music2 className="h-4 w-4" />
            Stage (chords)
          </button>
        </div>
        <p className="mt-1.5 text-xs text-fg-subtle">Full screen na susunod sa laptop. Para sa tablet o TV na nasa parehong WiFi. Tap sa screen para lumabas.</p>
      </div>
      <button onClick={onBackground} className="btn btn-secondary h-14 w-full rounded-xl text-sm" data-testid="remote-open-bg">
        <ImageIcon className="h-4 w-4" />
        Background ng lyrics
      </button>
      <div className="grid grid-cols-2 gap-2">
        <button onClick={onDisconnect} className="btn btn-ghost h-12 rounded-xl text-sm text-fg-muted" data-testid="remote-disconnect">
          <LogOut className="h-4 w-4" />
          Disconnect
        </button>
        <button onClick={onClose} className="btn btn-ghost h-12 rounded-xl text-sm">
          Isara
        </button>
      </div>
    </div>
  </div>
);

/**
 * This device as a screen: "main" = what the projector shows, "stage" = lyrics with chords for musicians.
 * It only follows the laptop (never sends anything). Pictures are the small copies phones get, and a
 * video background shows as its still picture. The screen is kept awake where the browser allows it.
 */
export const RemoteScreen: React.FC<{ kind: ScreenKind; live: RemoteSnapshot["live"] | undefined; waiting: string; connected: boolean; onExit: () => void }> = ({ kind, live, waiting, connected, onExit }) => {
  const [bar, setBar] = useState(true);
  const [prefs, setPrefs] = useState<StagePrefs>(loadStagePrefs);
  const [clock, setClock] = useState("");
  const [isFull, setIsFull] = useState(() => !!document.fullscreenElement);
  const hideTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  const showBar = useCallback(() => {
    setBar(true);
    clearTimeout(hideTimer.current);
    hideTimer.current = setTimeout(() => setBar(false), 4000);
  }, []);
  useEffect(() => {
    showBar();
    return () => clearTimeout(hideTimer.current);
  }, [showBar]);

  useEffect(() => {
    const tick = () => setClock(new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }));
    tick();
    const t = setInterval(tick, 10000);
    const onFs = () => setIsFull(!!document.fullscreenElement);
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && !document.fullscreenElement && onExit();
    document.addEventListener("fullscreenchange", onFs);
    window.addEventListener("keydown", onKey);
    return () => {
      clearInterval(t);
      document.removeEventListener("fullscreenchange", onFs);
      window.removeEventListener("keydown", onKey);
    };
  }, [onExit]);

  // keep the screen on (Screen Wake Lock; it is dropped when the page is hidden, so ask again when it is back)
  useEffect(() => {
    type Lock = { release: () => Promise<void> };
    const wl = (navigator as Navigator & { wakeLock?: { request: (t: "screen") => Promise<Lock> } }).wakeLock;
    if (!wl) return;
    let lock: Lock | null = null;
    let stopped = false;
    const get = () => {
      if (document.hidden) return;
      wl.request("screen")
        .then((l) => {
          if (stopped) void l.release().catch(() => {});
          else lock = l;
        })
        .catch(() => {});
    };
    get();
    document.addEventListener("visibilitychange", get);
    return () => {
      stopped = true;
      document.removeEventListener("visibilitychange", get);
      void lock?.release().catch(() => {});
    };
  }, []);

  const setPref = (x: Partial<StagePrefs>) =>
    setPrefs((prev) => {
      const next = { ...prev, ...x };
      try {
        localStorage.setItem(STAGE_PREFS_KEY, JSON.stringify(next));
      } catch {
        /* storage blocked */
      }
      return next;
    });

  const wait = (
    <div className="grid h-full w-full place-items-center bg-black p-6 text-center text-sm text-zinc-500" data-testid="remote-screen-waiting">
      Naghihintay sa laptop… ({waiting})
    </div>
  );
  const barBtn = "touch-44 inline-flex items-center justify-center gap-1 rounded-md px-2 text-sm hover:bg-white/10";

  return (
    <div className={`fixed inset-0 z-50 grid place-items-center overflow-hidden bg-black text-white ${bar ? "" : "cursor-none"}`} onClick={showBar} onMouseMove={showBar} data-testid="remote-screen" data-kind={kind}>
      {kind === "main" ? (
        // 16:9 box that fits the device (black bars where it does not)
        <div style={{ width: "min(100vw, calc(100dvh * 16 / 9))" }}>{live ? <LiveMainScreen liveState={live} playVideo={false} /> : <div className="aspect-video w-full">{wait}</div>}</div>
      ) : live ? (
        <StageView state={live} prefs={prefs} clock={clock} />
      ) : (
        wait
      )}

      {/* controls: shown for a few seconds after a tap */}
      <div
        className={`fixed inset-x-0 top-0 flex flex-wrap items-center gap-1 bg-zinc-950/90 px-2 pb-1.5 pt-[max(0.375rem,env(safe-area-inset-top))] text-zinc-200 ring-1 ring-white/10 transition-opacity duration-300 ${
          bar ? "opacity-100" : "pointer-events-none opacity-0"
        }`}
        onClick={(e) => {
          e.stopPropagation();
          showBar();
        }}
        data-testid="remote-screen-bar"
      >
        <span className="inline-flex items-center gap-1.5 px-1 text-xs">
          <span className={`h-1.5 w-1.5 rounded-full ${connected ? "bg-ok" : "bg-warn"}`} />
          {kind === "main" ? "Projector" : "Stage"}
        </span>
        {kind === "stage" && (
          <>
            <span className="mx-1 h-5 w-px bg-white/15" />
            <span className="text-xs text-zinc-500">Key</span>
            <button onClick={() => setPref({ transpose: Math.max(-11, prefs.transpose - 1) })} className={barBtn} aria-label="Transpose down">
              <Minus className="h-4 w-4" />
            </button>
            <button onClick={() => setPref({ transpose: 0 })} className="min-w-9 rounded-md px-1 py-2 font-mono text-sm tabular-nums hover:bg-white/10" title="Balik sa orihinal">
              {prefs.transpose > 0 ? `+${prefs.transpose}` : prefs.transpose}
            </button>
            <button onClick={() => setPref({ transpose: Math.min(11, prefs.transpose + 1) })} className={barBtn} aria-label="Transpose up">
              <Plus className="h-4 w-4" />
            </button>
            <button onClick={() => setPref({ size: Math.max(0.6, +(prefs.size - 0.1).toFixed(2)) })} className={barBtn} aria-label="Mas maliit na text">
              A−
            </button>
            <button onClick={() => setPref({ size: Math.min(1.8, +(prefs.size + 0.1).toFixed(2)) })} className={barBtn} aria-label="Mas malaking text">
              A+
            </button>
            <button onClick={() => setPref({ chords: !prefs.chords })} className={`${barBtn} ${prefs.chords ? "bg-amber-400/20 text-amber-200" : ""}`} aria-pressed={prefs.chords}>
              <Music2 className="h-4 w-4" />
              Chords
            </button>
          </>
        )}
        <span className="ml-auto" />
        {!isFull && !!document.documentElement.requestFullscreen && (
          <button onClick={enterFullscreen} className={barBtn}>
            <Maximize2 className="h-4 w-4" />
            Fullscreen
          </button>
        )}
        <button onClick={onExit} className={`${barBtn} bg-white/10 font-semibold`} data-testid="remote-screen-exit">
          <X className="h-4 w-4" />
          Lumabas
        </button>
      </div>
    </div>
  );
};
