// 2026-12-02 (Jarvis): moved verbatim from WorkflowCanvasSimulator.tsx (review #10, Phase 1: JSX only).
// No behavior change: state and handlers stay in the Simulator and come in as props.
import React from "react";
import { MonitorUp, Music2, ScreenShare, RefreshCw, Lock, X, Copy } from "lucide-react";
import { ScheduleItem, LiveState, TextStyle } from "../../types";
import { LiveMainScreen } from "../LiveScreen";
import { canUseSecondScreen, loadScreenChoice, ScreenChoice, OutputKind } from "../../lib/liveChannel";
import { openAccount } from "../../lib/auth";
import { formatCode } from "../../lib/remoteCloudCore";
import { TextStyleEditor } from "../TextStyleEditor";
import { ThemePicker, ThemeScope } from "../ThemePicker";
import { PresentationTheme, ThemeStore } from "../../lib/presentationThemes";

export interface OutputToolsProps {
  popoverRef: React.RefObject<HTMLDivElement>;
  tool: "projector" | "phone" | "style" | "theme";
  setTool: React.Dispatch<React.SetStateAction<"projector" | "phone" | "style" | "theme">>;
  handleOpenOutput: (secondScreen: boolean, kind?: OutputKind, pickKey?: string) => Promise<void>;
  outputCount: number;
  stageCount: number;
  handleListScreens: () => Promise<void>;
  screens: ScreenChoice[];
  setScreens: React.Dispatch<React.SetStateAction<ScreenChoice[]>>;
  outputNotice: { text: string; tone: "ok" | "warn"; };
  remote: import("../../lib/remoteLink").RemoteHost;
  auth: import("../../lib/auth").AuthState;
  shownLive: LiveState;
  themeStore: ThemeStore;
  currentScheduleItem: ScheduleItem;
  cleanTitle: (t: string) => string;
  handleApplyTheme: (theme: PresentationTheme, scope: ThemeScope) => Promise<string | null>;
  handleSaveTheme: (name: string) => void;
  handleRenameTheme: (id: string, name: string) => void;
  handleDeleteTheme: (id: string) => void;
  canUndoTheme: boolean;
  handleUndoTheme: () => void;
  styleTarget: "item" | "global";
  setStyleTarget: React.Dispatch<React.SetStateAction<"item" | "global">>;
  globalStyle: TextStyle;
  handleGlobalStyle: (next: TextStyle) => void;
  fitNote: { text: string; warn: boolean; } | { text: string; warn?: undefined; };
  handleItemStyle: (itemId: string, next: TextStyle | null) => void;
}

export const OutputTools: React.FC<OutputToolsProps> = ({
  popoverRef,
  tool,
  setTool,
  handleOpenOutput,
  outputCount,
  stageCount,
  handleListScreens,
  screens,
  setScreens,
  outputNotice,
  remote,
  auth,
  shownLive,
  themeStore,
  currentScheduleItem,
  cleanTitle,
  handleApplyTheme,
  handleSaveTheme,
  handleRenameTheme,
  handleDeleteTheme,
  canUndoTheme,
  handleUndoTheme,
  styleTarget,
  setStyleTarget,
  globalStyle,
  handleGlobalStyle,
  fitNote,
  handleItemStyle,
}) => (
  <div
    ref={popoverRef}
    role="region"
    aria-label={tool === "projector" ? "Projector output" : tool === "phone" ? "Phone remote" : tool === "theme" ? "Presentation themes" : "Text style"}
    className="scroll-mt-3 rounded-lg border border-line bg-surface-2 p-3"
  >
    <div className="mb-2.5 flex items-center justify-between">
      <span className="text-sm font-semibold text-fg">{tool === "projector" ? "Projector output" : tool === "phone" ? "Phone remote" : tool === "theme" ? "Presentation themes" : "Text style"}</span>
      <button onClick={() => setTool(null)} className="btn btn-ghost btn-icon h-7 w-7" aria-label="Isara">
        <X className="h-4 w-4" />
      </button>
    </div>

    {tool === "projector" && (
      <div className="space-y-2">
        <div className="flex flex-wrap items-center gap-1.5">
          <button onClick={() => handleOpenOutput(false)} className="btn btn-secondary" title="Buksan ang LIVE screen sa hiwalay na window (para sa projector)">
            <MonitorUp className="h-3.5 w-3.5" />
            Open output window
          </button>
          {canUseSecondScreen() && (
            <button onClick={() => handleOpenOutput(true)} className="btn btn-ghost" title="Chrome/Edge: ilagay agad sa second screen (hihingi ng permiso)">
              <ScreenShare className="h-3.5 w-3.5" />
              On 2nd screen
            </button>
          )}
        </div>
        <p className={`inline-flex items-center gap-1.5 text-xs ${outputCount ? "text-fg" : "text-fg-subtle"}`}>
          <span className={`h-1.5 w-1.5 rounded-full ${outputCount ? "bg-ok" : "bg-fg-subtle"}`} />
          {outputCount ? `Projector connected${outputCount > 1 ? ` (${outputCount})` : ""}` : "No output window"}
        </p>

        {/* 2026-11-08 (Mira): Stage screen — TV for musicians / worship leaders: lyrics with chords */}
        <div className="space-y-1.5 border-t border-line pt-2">
          <div className="text-xs font-semibold text-fg">Stage screen (musicians · chords)</div>
          <div className="flex flex-wrap items-center gap-1.5">
            <button onClick={() => handleOpenOutput(false, "stage")} className="btn btn-secondary" title="Lyrics na may chords + susunod na slide, para sa TV ng musicians" data-testid="open-stage">
              <Music2 className="h-3.5 w-3.5" />
              Open Stage screen
            </button>
            {canUseSecondScreen() && (
              <button onClick={() => handleOpenOutput(true, "stage")} className="btn btn-ghost" title="Chrome/Edge: ilagay agad sa ibang screen (hihingi ng permiso)">
                <ScreenShare className="h-3.5 w-3.5" />
                On other screen
              </button>
            )}
          </div>
          <p className={`inline-flex items-center gap-1.5 text-xs ${stageCount ? "text-fg" : "text-fg-subtle"}`}>
            <span className={`h-1.5 w-1.5 rounded-full ${stageCount ? "bg-ok" : "bg-fg-subtle"}`} />
            {stageCount ? `Stage screen connected${stageCount > 1 ? ` (${stageCount})` : ""}` : "No Stage screen"}
          </p>
          <p className="text-xs text-fg-subtle">Hindi nagba-black ang Stage screen kapag Black / Clear sa projector, para tuloy-tuloy ang musicians.</p>
        </div>

        {/* 2026-11-08: laptop + projector + TV → choose which screen gets which window (remembered) */}
        {canUseSecondScreen() && (
          <div className="space-y-1.5 border-t border-line pt-2">
            <button onClick={handleListScreens} className="btn btn-ghost" data-testid="pick-screens">
              <ScreenShare className="h-3.5 w-3.5" />
              Piliin ang screen
            </button>
            {screens && (
              <ul className="space-y-1">
                {screens.map((sc) => {
                  const isMain = loadScreenChoice("main") === sc.key;
                  const isStage = loadScreenChoice("stage") === sc.key;
                  return (
                    <li key={sc.key} className="flex flex-wrap items-center gap-1.5 rounded-md bg-surface-2 px-2 py-1.5 text-xs">
                      <span className="min-w-0 flex-1 truncate text-fg" title={sc.label}>
                        {sc.label} <span className="text-fg-subtle">· {sc.width}×{sc.height}{sc.isCurrent ? " · ito" : ""}</span>
                      </span>
                      <button
                        onClick={() => handleOpenOutput(true, "main", sc.key).then(() => setScreens((s) => (s ? [...s] : s)))}
                        className={`btn ${isMain ? "btn-primary" : "btn-ghost"} h-7 px-2 text-xs`}
                        aria-pressed={isMain}
                      >
                        Projector
                      </button>
                      <button
                        onClick={() => handleOpenOutput(true, "stage", sc.key).then(() => setScreens((s) => (s ? [...s] : s)))}
                        className={`btn ${isStage ? "btn-primary" : "btn-ghost"} h-7 px-2 text-xs`}
                        aria-pressed={isStage}
                      >
                        Stage
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
        )}
        {outputNotice && <p role="status" className={outputNotice.tone === "ok" ? "notice-ok" : "notice-warn"}>{outputNotice.text}</p>}
      </div>
    )}

    {tool === "phone" && remote.availability === "locked" && (
      <div className="space-y-2 text-xs text-fg-muted" data-testid="remote-locked">
        <p className="inline-flex items-center gap-1.5 font-semibold text-fg">
          <Lock className="h-3.5 w-3.5" />
          Para sa Basic at Pro plan ang phone remote
        </p>
        <p>Kontrolin ang Live, schedule, Bible at alerts mula sa phone sa parehong WiFi. Libre pa rin ang songs, Bible at projection.</p>
        {auth.status === "user" ? (
          <>
            <p className="notice-warn">Free ang plan ng account na <span className="break-all text-fg">{auth.name}</span>.</p>
            <button onClick={openAccount} className="btn btn-primary btn-sm" data-testid="remote-locked-plans">
              Tingnan ang plans
            </button>
          </>
        ) : (
          <button onClick={openAccount} className="btn btn-primary btn-sm" data-testid="remote-locked-login">
            Mag-login o gumawa ng account
          </button>
        )}
      </div>
    )}

    {tool === "phone" && remote.availability !== "locked" && (
      <div className="space-y-2 text-xs text-fg-muted">
        <p className={`inline-flex items-center gap-1.5 ${remote.phones ? "text-fg" : "text-fg-subtle"}`}>
          <span className={`h-1.5 w-1.5 rounded-full ${remote.phones ? "bg-ok" : "bg-fg-subtle"}`} />
          {remote.phones ? `Phone connected${remote.phones > 1 ? ` (${remote.phones})` : ""}` : "No phone"}
        </p>

        {remote.availability === "ready" && !remote.active && (
          <div role="status" className="notice-warn space-y-1.5">
            <p>Ibang Simulator tab ang sinusunod ng phone ngayon, kaya iba ang schedule na nakikita roon.</p>
            <button onClick={() => remote.takeOver()} className="btn btn-sm">Gamitin ang tab na ito</button>
          </div>
        )}
        {remote.availability === "ready" && remote.mode === "lan" ? (
          <div className="space-y-2.5">
            <div className="flex items-end justify-between gap-2">
              <div>
                <div className="eyebrow mb-1">PIN</div>
                <div className="font-mono text-2xl font-semibold tracking-[0.25em] text-fg" data-testid="remote-pin">
                  {remote.pin}
                </div>
              </div>
              <button onClick={() => remote.newPin()} className="btn btn-ghost btn-sm" title="Bagong PIN — mala-logout ang lahat ng phone">
                <RefreshCw className="h-3.5 w-3.5" />
                New PIN
              </button>
            </div>
            <div>
              <div className="mb-1">Buksan sa phone (dapat parehong WiFi ng laptop):</div>
              {remote.urls.length ? (
                <ul className="space-y-1">
                  {remote.urls.map((u) => (
                    <li key={u} className="select-all break-all rounded bg-surface px-2 py-1 font-mono text-sm text-fg">
                      {u}
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="notice-warn">Walang nakitang network. Ikonekta ang laptop sa WiFi.</p>
              )}
              {remote.urls.length > 1 && <p className="mt-1">Kung marami: piliin ang address ng WiFi (madalas 192.168.x.x).</p>}
            </div>
            <p>
              Hindi bumubukas sa phone? Sa Windows, payagan ang <span className="text-fg">Node.js</span> sa <span className="text-fg">Private network</span> (Windows
              Firewall), at dapat "Private" ang WiFi network ng laptop.
            </p>
          </div>
        ) : remote.availability === "ready" && remote.mode === "cloud" ? (
          // 2026-12-05 (Jarvis): online remote (live site) — room code + link, works on mobile data too
          <div className="space-y-2.5" data-testid="remote-cloud">
            <div className="flex items-end justify-between gap-2">
              <div>
                <div className="eyebrow mb-1">Code (online)</div>
                <div className="font-mono text-2xl font-semibold tracking-[0.15em] text-fg" data-testid="remote-code">
                  {formatCode(remote.code)}
                </div>
              </div>
              <button onClick={() => remote.newPin()} className="btn btn-ghost btn-sm" title="Bagong code — mala-logout ang lahat ng phone" data-testid="remote-new-code">
                <RefreshCw className="h-3.5 w-3.5" />
                Bagong code
              </button>
            </div>
            <div>
              <div className="mb-1">Buksan sa phone (kahit mobile data, hindi kailangan ng parehong WiFi):</div>
              <div className="flex items-start gap-1.5">
                <div className="min-w-0 flex-1 select-all break-all rounded bg-surface px-2 py-1 font-mono text-sm text-fg" data-testid="remote-link">
                  {remote.link}
                </div>
                <button
                  onClick={() => void navigator.clipboard?.writeText(remote.link).catch(() => {})}
                  className="btn btn-ghost btn-icon btn-sm shrink-0"
                  title="Kopyahin ang link"
                  aria-label="Kopyahin ang link"
                >
                  <Copy className="h-3.5 w-3.5" />
                </button>
              </div>
              <p className="mt-1">
                O buksan ang <span className="font-mono text-fg">{location.host}/?remote</span> at i-type ang code.
              </p>
            </div>
            <p>Online ito, kaya kailangan ng internet sa laptop at sa phone. Walang internet? Gamitin ang npm start (parehong WiFi, may PIN).</p>
            <button onClick={() => void remote.stopCloud()} className="btn btn-ghost btn-sm" data-testid="remote-cloud-stop">
              I-off ang online remote
            </button>
          </div>
        ) : remote.availability === "cloud-off" ? (
          <div className="space-y-2" data-testid="remote-cloud-off">
            <p>
              Walang local server dito (live site), kaya <span className="text-fg">online</span> ang phone remote: dadaan sa internet, at gagana kahit hindi parehong WiFi
              ang phone at laptop.
            </p>
            {remote.cloudError && (
              <p role="alert" className="notice-warn">
                {remote.cloudError}
              </p>
            )}
            <button onClick={() => remote.startCloud()} className="btn btn-primary btn-sm" data-testid="remote-cloud-start">
              I-on ang online remote
            </button>
          </div>
        ) : remote.availability === "not-local" ? (
          <p className="notice-warn">Para makita ang PIN, buksan ang app sa laptop gamit ang http://localhost:3000.</p>
        ) : remote.availability === "checking" ? (
          <p>Sinusuri…</p>
        ) : (
          <p className="notice-warn">
            Gumagana lang ang phone remote kapag naka-run ang app sa laptop (<span className="font-mono">npm run dev</span> o{" "}
            <span className="font-mono">npm start</span>), hindi sa web.app na version.
          </p>
        )}
      </div>
    )}

    {tool === "theme" && (
      <div className="space-y-3">
        <div className="flex items-center gap-3">
          <div className="w-40 shrink-0 overflow-hidden rounded ring-1 ring-live/50" data-testid="theme-live-mini">
            <LiveMainScreen liveState={shownLive} fade={false} playVideo={false} />
          </div>
          <p className="text-xs text-fg-subtle">Live ngayon — makikita mo agad dito kapag ang item na naka-live ang pinalitan.</p>
        </div>
        <ThemePicker
          store={themeStore}
          currentItem={currentScheduleItem}
          itemLabel={currentScheduleItem ? cleanTitle(currentScheduleItem.title) : ""}
          onApply={handleApplyTheme}
          onSaveFromItem={handleSaveTheme}
          onRename={handleRenameTheme}
          onDelete={handleDeleteTheme}
          canUndo={canUndoTheme}
          onUndo={handleUndoTheme}
        />
      </div>
    )}

    {tool === "style" && <div className="space-y-3">
      {/* small copy of the Live screen, so changes are visible while the big one is scrolled away */}
      <div className="flex items-center gap-3">
        <div className="w-40 shrink-0 overflow-hidden rounded ring-1 ring-live/50" data-testid="style-live-mini">
          <LiveMainScreen liveState={shownLive} fade={false} playVideo={false} />
        </div>
        <p className="text-xs text-fg-subtle">Live ngayon — dito mo makikita agad ang binabago mo.</p>
      </div>
        <div className="seg grid w-full grid-cols-2" role="tablist" aria-label="Saan i-apply">
          <button role="tab" aria-selected={styleTarget === "global"} onClick={() => setStyleTarget("global")} className="seg-item">
            Global (lahat)
          </button>
          <button
            role="tab"
            aria-selected={styleTarget === "item"}
            onClick={() => setStyleTarget("item")}
            className="seg-item min-w-0"
            title={currentScheduleItem ? cleanTitle(currentScheduleItem.title) : ""}
          >
            <span className="truncate">Itong item{currentScheduleItem ? `: ${cleanTitle(currentScheduleItem.title)}` : ""}</span>
          </button>
        </div>
        {styleTarget === "global" ? (
          <>
            <p className="text-xs text-fg-subtle">Para sa lahat ng slide, maliban sa item na may sariling style.</p>
            <TextStyleEditor value={globalStyle} onChange={handleGlobalStyle} fitNote={fitNote} />
          </>
        ) : !currentScheduleItem ? (
          <p className="text-xs text-fg-subtle">Pumili muna ng item sa Schedule.</p>
        ) : currentScheduleItem.textStyle ? (
          <>
            <div className="flex items-center justify-between gap-2">
              <p className="text-xs text-fg-subtle">Sariling style ng item na ito lang.</p>
              <button onClick={() => handleItemStyle(currentScheduleItem.id, null)} className="btn btn-ghost btn-sm">
                Ibalik sa global
              </button>
            </div>
            <TextStyleEditor value={currentScheduleItem.textStyle} onChange={(next) => handleItemStyle(currentScheduleItem.id, next)} fitNote={fitNote} />
          </>
        ) : (
          <div className="space-y-2">
            <p className="text-xs text-fg-subtle">Ginagamit ng item na ito ang global na style.</p>
            <button onClick={() => handleItemStyle(currentScheduleItem.id, { ...globalStyle })} className="btn btn-secondary">
              Gumawa ng sariling style para sa item na ito
            </button>
          </div>
        )}
    </div>}
  </div>
);
