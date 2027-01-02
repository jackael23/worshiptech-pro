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
import { RemoteLinks } from "./RemoteQr";

export interface OutputToolsProps {
  popoverRef: React.RefObject<HTMLDivElement>;
  tool: "projector" | "phone" | "style" | "theme";
  setTool: React.Dispatch<React.SetStateAction<"projector" | "phone" | "style" | "theme">>;
  handleOpenOutput: (secondScreen: boolean, kind?: OutputKind, pickKey?: string) => Promise<void>;
  handleCloseOutput: () => void;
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
  handleCloseOutput,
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
      <button onClick={() => setTool(null)} className="btn btn-ghost btn-icon h-7 w-7" aria-label="Close">
        <X className="h-4 w-4" />
      </button>
    </div>

    {tool === "projector" && (
      <div className="space-y-2">
        <div className="flex flex-wrap items-center gap-1.5">
          {/* 2027-01-02 (Mira): one button — goes straight to the second screen ("On 2nd screen" was merged in) */}
          <button
            onClick={() => handleOpenOutput(true)}
            className="btn btn-secondary"
            title={outputCount ? "Press again to make the projector window fullscreen" : "Open the LIVE screen on the projector (second screen)"}
            data-testid="open-output"
          >
            <MonitorUp className="h-3.5 w-3.5" />
            Open output window
          </button>
          {outputCount > 0 && (
            <button onClick={handleCloseOutput} className="btn btn-ghost" title="Close the window on the projector" data-testid="close-output">
              <X className="h-3.5 w-3.5" />
              Close output window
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
            <button onClick={() => handleOpenOutput(false, "stage")} className="btn btn-secondary" title="Lyrics with chords + next slide, for the musicians' TV" data-testid="open-stage">
              <Music2 className="h-3.5 w-3.5" />
              Open Stage screen
            </button>
            {canUseSecondScreen() && (
              <button onClick={() => handleOpenOutput(true, "stage")} className="btn btn-ghost" title="Chrome/Edge: put it right on another screen (asks for permission)">
                <ScreenShare className="h-3.5 w-3.5" />
                On other screen
              </button>
            )}
          </div>
          <p className={`inline-flex items-center gap-1.5 text-xs ${stageCount ? "text-fg" : "text-fg-subtle"}`}>
            <span className={`h-1.5 w-1.5 rounded-full ${stageCount ? "bg-ok" : "bg-fg-subtle"}`} />
            {stageCount ? `Stage screen connected${stageCount > 1 ? ` (${stageCount})` : ""}` : "No Stage screen"}
          </p>
          <p className="text-xs text-fg-subtle">The Stage screen does not go black when you use Black / Clear on the projector, so the musicians can keep going.</p>
        </div>

        {/* 2026-11-08: laptop + projector + TV → choose which screen gets which window (remembered) */}
        {canUseSecondScreen() && (
          <div className="space-y-1.5 border-t border-line pt-2">
            <button onClick={handleListScreens} className="btn btn-ghost" data-testid="pick-screens">
              <ScreenShare className="h-3.5 w-3.5" />
              Choose the screen
            </button>
            {screens && (
              <ul className="space-y-1">
                {screens.map((sc) => {
                  const isMain = loadScreenChoice("main") === sc.key;
                  const isStage = loadScreenChoice("stage") === sc.key;
                  return (
                    <li key={sc.key} className="flex flex-wrap items-center gap-1.5 rounded-md bg-surface-2 px-2 py-1.5 text-xs">
                      <span className="min-w-0 flex-1 truncate text-fg" title={sc.label}>
                        {sc.label} <span className="text-fg-subtle">· {sc.width}×{sc.height}{sc.isCurrent ? " · this one" : ""}</span>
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
          The phone remote is for Basic and Pro plans
        </p>
        <p>Control Live, the schedule, Bible, and alerts from a phone on the same WiFi. Songs, Bible, and projection are still free.</p>
        {auth.status === "user" ? (
          <>
            <p className="notice-warn">This account is on the Free plan: <span className="break-all text-fg">{auth.name}</span>.</p>
            <button onClick={openAccount} className="btn btn-primary btn-sm" data-testid="remote-locked-plans">
              See plans
            </button>
          </>
        ) : (
          <button onClick={openAccount} className="btn btn-primary btn-sm" data-testid="remote-locked-login">
            Log in or create an account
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
            <p>The phone is following another Simulator tab right now, so it shows a different schedule.</p>
            <button onClick={() => remote.takeOver()} className="btn btn-sm">Use this tab</button>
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
              <button onClick={() => remote.newPin()} className="btn btn-ghost btn-sm" title="New PIN — logs out all phones">
                <RefreshCw className="h-3.5 w-3.5" />
                New PIN
              </button>
            </div>
            {/* 2026-12-09 (Mira): QR code (PIN included) + the address list — see RemoteQr.tsx */}
            <RemoteLinks urls={remote.urls} pin={remote.pin} />
            <p>
              Doesn't open on the phone? On Windows, allow <span className="text-fg">Node.js</span> on <span className="text-fg">Private network</span> (Windows Firewall), and the laptop's WiFi network must be set to "Private".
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
              <button onClick={() => remote.newPin()} className="btn btn-ghost btn-sm" title="New code — logs out all phones" data-testid="remote-new-code">
                <RefreshCw className="h-3.5 w-3.5" />
                New code
              </button>
            </div>
            <div>
              <div className="mb-1">Open on the phone (mobile data works too, no need for the same WiFi):</div>
              <div className="flex items-start gap-1.5">
                <div className="min-w-0 flex-1 select-all break-all rounded bg-surface px-2 py-1 font-mono text-sm text-fg" data-testid="remote-link">
                  {remote.link}
                </div>
                <button
                  onClick={() => void navigator.clipboard?.writeText(remote.link).catch(() => {})}
                  className="btn btn-ghost btn-icon btn-sm shrink-0"
                  title="Copy the link"
                  aria-label="Copy the link"
                >
                  <Copy className="h-3.5 w-3.5" />
                </button>
              </div>
              <p className="mt-1">
                Or open <span className="font-mono text-fg">{location.host}/?remote</span> and type the code.
              </p>
            </div>
            <p>This works online, so both the laptop and the phone need internet. No internet? Use npm start (same WiFi, with a PIN).</p>
            <button onClick={() => void remote.stopCloud()} className="btn btn-ghost btn-sm" data-testid="remote-cloud-stop">
              Turn off online remote
            </button>
          </div>
        ) : remote.availability === "cloud-off" ? (
          <div className="space-y-2" data-testid="remote-cloud-off">
            <p>
              There is no local server here (live site), so it works <span className="text-fg">online</span> — the phone remote goes through the internet, and works even if the phone and laptop are not on the same WiFi.
            </p>
            {remote.cloudError && (
              <p role="alert" className="notice-warn">
                {remote.cloudError}
              </p>
            )}
            <button onClick={() => remote.startCloud()} className="btn btn-primary btn-sm" data-testid="remote-cloud-start">
              Turn on online remote
            </button>
          </div>
        ) : remote.availability === "not-local" ? (
          <p className="notice-warn">To see the PIN, open the app on the laptop at http://localhost:3000.</p>
        ) : remote.availability === "checking" ? (
          <p>Checking…</p>
        ) : (
          <p className="notice-warn">
            The phone remote only works when the app is running on the laptop (<span className="font-mono">npm run dev</span> or{" "}
            <span className="font-mono">npm start</span>), not on the web.app version.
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
          <p className="text-xs text-fg-subtle">Live now — you will see it here right away when you change the item that is live.</p>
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
        <p className="text-xs text-fg-subtle">Live now — your changes show here right away.</p>
      </div>
        <div className="seg grid w-full grid-cols-2" role="tablist" aria-label="Apply to">
          <button role="tab" aria-selected={styleTarget === "global"} onClick={() => setStyleTarget("global")} className="seg-item">
            Global (all)
          </button>
          <button
            role="tab"
            aria-selected={styleTarget === "item"}
            onClick={() => setStyleTarget("item")}
            className="seg-item min-w-0"
            title={currentScheduleItem ? cleanTitle(currentScheduleItem.title) : ""}
          >
            <span className="truncate">This item{currentScheduleItem ? `: ${cleanTitle(currentScheduleItem.title)}` : ""}</span>
          </button>
        </div>
        {styleTarget === "global" ? (
          <>
            <p className="text-xs text-fg-subtle">For all slides, except items with their own style.</p>
            <TextStyleEditor value={globalStyle} onChange={handleGlobalStyle} fitNote={fitNote} />
          </>
        ) : !currentScheduleItem ? (
          <p className="text-xs text-fg-subtle">Choose an item in the Schedule first.</p>
        ) : currentScheduleItem.textStyle ? (
          <>
            <div className="flex items-center justify-between gap-2">
              <p className="text-xs text-fg-subtle">This item's own style only.</p>
              <button onClick={() => handleItemStyle(currentScheduleItem.id, null)} className="btn btn-ghost btn-sm">
                Back to global
              </button>
            </div>
            <TextStyleEditor value={currentScheduleItem.textStyle} onChange={(next) => handleItemStyle(currentScheduleItem.id, next)} fitNote={fitNote} />
          </>
        ) : (
          <div className="space-y-2">
            <p className="text-xs text-fg-subtle">This item uses the global style.</p>
            <button onClick={() => handleItemStyle(currentScheduleItem.id, { ...globalStyle })} className="btn btn-secondary">
              Create a separate style for this item
            </button>
          </div>
        )}
    </div>}
  </div>
);
