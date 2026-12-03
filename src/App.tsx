/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { Suspense, lazy, useEffect, useRef, useState } from "react";
import { Header, MobileNav, AppTab } from "./components/Header";
import { AppBackdrop } from "./components/AppBackdrop";
import { Appearance, applyAppearance, loadAppearance, resolveMode, saveAppearance, systemPrefersDark } from "./lib/appearance";
import { EasyWorshipVersion, SupportedLanguage, LiveState } from "./types";
import { SAMPLE_SONGS } from "./data/easyworshipData";
import { openLiveChannel, LiveMessage, OUTPUT_TIMEOUT_MS } from "./lib/liveChannel";
import { useLogoFrame, withLogo } from "./lib/logoStore";
import { buildLabel, BUILD_TIME_ISO } from "./lib/buildInfo";

// 2026-11-09: tabs load on first open (own chunks) — Chat brings react-markdown, the
// Simulator brings PouchDB; neither is needed until that tab is shown.
const ChatAssistant = lazy(() => import("./components/ChatAssistant").then((m) => ({ default: m.ChatAssistant })));
const WorkflowCanvasSimulator = lazy(() => import("./components/WorkflowCanvasSimulator").then((m) => ({ default: m.WorkflowCanvasSimulator })));
const VisualGuidesDeck = lazy(() => import("./components/VisualGuidesDeck").then((m) => ({ default: m.VisualGuidesDeck })));
const ShortcutsPanel = lazy(() => import("./components/ShortcutsPanel").then((m) => ({ default: m.ShortcutsPanel })));
// 2026-12-03 (Mira): build date for the footer (computed once).
const BUILD_LABEL = buildLabel();

function TabLoading() {
  return <div className="m-auto p-8 text-sm text-fg-muted">Naglo-load…</div>;
}


export default function App() {
  const [version, setVersion] = useState<EasyWorshipVersion>("EasyWorship 7");
  const [language, setLanguage] = useState<SupportedLanguage>("Tagalog");
  // 2026-10-29 (Jarvis): Simulator opens first (sabi ni Jack); Chat is one click away.
  const [activeTab, setActiveTab] = useState<AppTab>("simulator");
  // 2026-10-28 (Jarvis): theme saved in this browser; index.html applies it before first paint.
  // 2026-11-07 (Mira): now "Appearance" — mode (dark/light/auto), accent, app background (lib/appearance.ts).
  const [appearance, setAppearance] = useState<Appearance>(loadAppearance);
  const [systemDark, setSystemDark] = useState(systemPrefersDark);
  const resolvedMode = resolveMode(appearance.mode, systemDark);

  useEffect(() => {
    if (appearance.mode !== "auto") return;
    let mq: MediaQueryList | null = null;
    try {
      mq = window.matchMedia("(prefers-color-scheme: dark)");
    } catch {
      return;
    }
    const on = () => setSystemDark(mq!.matches);
    on();
    mq.addEventListener("change", on);
    return () => mq!.removeEventListener("change", on);
  }, [appearance.mode]);

  useEffect(() => {
    applyAppearance(appearance, resolvedMode);
    saveAppearance(appearance, resolvedMode);
  }, [appearance, resolvedMode]);

  // 2026-12-02 (Jarvis): opens in Standby (nothing on air). It used to open with a demo slide
  // "ON AIR", which looked real in a church. Go Live (or the phone's Next) puts a slide on air.
  const [liveState, setLiveState] = useState<LiveState>({
    isLive: false,
    isBlackout: false,
    isClearText: false,
    isLogo: false,
    activeScheduleItemId: null,
    activeSlideIndex: 0,
    currentSlideLabel: "",
    currentSlideText: "",
    nextSlideText: undefined,
    backgroundMediaUrl: SAMPLE_SONGS[0].defaultBackground,
    // 2026-12-02: no real Foldback / NDI output exists, so these stay off (the header no longer shows them)
    ndiActive: false,
    foldbackEnabled: false,
    nurseryAlertText: "",
    nurseryAlertActive: false,
  });

  // 2026-10-28 (Jarvis): projector output windows (?output=main) — see lib/liveChannel.ts
  const initialLiveRef = useRef(liveState); // untouched default = never pushed over what a projector shows
  const liveRef = useRef(liveState);
  liveRef.current = liveState;
  // 2026-11-06: the custom Logo screen is merged in only when a frame is sent (see lib/logoStore.ts)
  const logo = useLogoFrame();
  const logoRef = useRef(logo);
  logoRef.current = logo;
  const [outputCount, setOutputCount] = useState(0);
  // 2026-11-08 (Mira): Stage screens (?output=stage) are counted apart from projectors
  const [stageCount, setStageCount] = useState(0);
  const chRef = useRef<ReturnType<typeof openLiveChannel>>(null);

  useEffect(() => {
    const seen = new Map<string, number>();
    const stages = new Set<string>(); // ids in `seen` that are Stage screens
    const recount = () => {
      let st = 0;
      for (const id of seen.keys()) if (stages.has(id)) st++;
      setOutputCount(seen.size - st);
      setStageCount(st);
    };
    const mountedAt = Date.now();
    const ch = openLiveChannel((m: LiveMessage) => {
      if (m.type === "output-hello" || m.type === "ping") {
        const isNew = !seen.has(m.id);
        seen.set(m.id, Date.now());
        if (m.kind === "stage") stages.add(m.id);
        recount();
        if (m.type === "output-hello" || isNew) ch?.post({ type: "frame", state: withLogo(liveRef.current, logoRef.current) });
      } else if (m.type === "bye") {
        seen.delete(m.id);
        stages.delete(m.id);
        recount();
      } else if (m.type === "frame-from-output") {
        seen.set(m.id, Date.now());
        recount();
        // after a reload, keep what the projector already shows (only if nothing was changed here yet)
        if (liveRef.current === initialLiveRef.current && Date.now() - mountedAt < 5000) setLiveState(m.state);
      } else if (m.type === "key") {
        // keys pressed in the output window run here (the Simulator listens on window)
        window.dispatchEvent(new KeyboardEvent("keydown", { key: m.key, ctrlKey: m.ctrlKey, bubbles: true }));
      }
    });
    chRef.current = ch;
    ch?.post({ type: "app-hello" });
    const sweep = setInterval(() => {
      const now = Date.now();
      for (const [id, t] of seen)
        if (now - t > OUTPUT_TIMEOUT_MS) {
          seen.delete(id);
          stages.delete(id);
        }
      recount();
    }, 2000);
    return () => {
      clearInterval(sweep);
      ch?.close();
    };
  }, []);

  useEffect(() => {
    if (liveState === initialLiveRef.current) return; // nothing changed yet — don't overwrite the projector
    chRef.current?.post({ type: "frame", state: withLogo(liveState, logo) });
  }, [liveState, logo]);

  const [initialAIQuery, setInitialAIQuery] = useState<string | null>(null);

  const handleAskAssistant = (query: string) => {
    setActiveTab("chat");
    setInitialAIQuery(query);
  };

  const fullBleed = activeTab === "chat" || activeTab === "simulator";

  return (
    // 2026-10-20 (Jarvis): app fills the screen (100dvh); only <main> scrolls.
    // 2026-10-28: design-system shell — app bar on top, bottom nav on phones.
    // 2026-11-07: "isolate" = own stacking layer, so the -z-10 backdrop sits above <body>'s color but under the panels
    <div className={`isolate h-dvh overflow-hidden text-fg flex flex-col font-sans ${appearance.bg.id ? "" : "bg-canvas app-glow"}`}>
      <AppBackdrop bg={appearance.bg} motion={appearance.motion} />
      <Header
        version={version}
        setVersion={setVersion}
        language={language}
        setLanguage={setLanguage}
        activeTab={activeTab}
        setActiveTab={setActiveTab}
        appearance={appearance}
        onAppearanceChange={setAppearance}
        status={activeTab === "simulator" ? { onAir: liveState.isLive && !liveState.isBlackout, projectors: outputCount, stages: stageCount } : null}
      />

      <main className="flex-1 min-h-0 overflow-y-auto w-full">
        <div
          className={`mx-auto flex w-full flex-col items-center justify-start p-2 sm:p-4 ${
            activeTab === "simulator" ? "max-w-[1600px]" : "max-w-7xl"
          } ${fullBleed ? "h-full" : "min-h-full"}`}
        >
          <Suspense fallback={<TabLoading />}>
          {activeTab === "chat" && (
            <ChatAssistant version={version} language={language} onOpenSimulator={() => setActiveTab("simulator")} onOpenGuides={() => setActiveTab("guides")} />
          )}

          {activeTab === "simulator" && (
            <WorkflowCanvasSimulator version={version} liveState={liveState} setLiveState={setLiveState} onAskAssistant={handleAskAssistant} outputCount={outputCount} stageCount={stageCount} />
          )}

          {activeTab === "guides" && (
            <VisualGuidesDeck version={version} language={language} onOpenSimulator={() => setActiveTab("simulator")} onAskAI={handleAskAssistant} />
          )}

          {activeTab === "shortcuts" && <ShortcutsPanel version={version} onAskAI={handleAskAssistant} />}
          </Suspense>
        </div>
      </main>

      {/* 2026-12-03 (Mira): build date, so Jack can check the live site has the newest deploy. Desktop only
          (one 20px row); phones / tablets see it in the Account window instead. */}
      {BUILD_LABEL && (
        <footer className="hidden shrink-0 items-center justify-end border-t border-line px-4 py-0.5 text-[11px] text-fg-subtle lg:flex" data-testid="app-footer">
          <span title={BUILD_TIME_ISO}>Build: {BUILD_LABEL}</span>
        </footer>
      )}

      <MobileNav activeTab={activeTab} setActiveTab={setActiveTab} />
    </div>
  );
}
