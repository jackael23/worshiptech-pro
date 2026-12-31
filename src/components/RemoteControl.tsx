/**
 * 2026-10-29 (Jarvis): Phone remote (opened at /?remote on a phone on the same WiFi).
 *  - PIN login (PIN is shown on the laptop: Simulator → Output → Phone remote).
 *  - Live: current + next slide, Prev / Next, GO LIVE (laptop preview), Black / Clear / Logo.
 *    2026-11-05 (Mira): + "Prev song / Next song" — first slide of the item before / after the one
 *    on air, without going to the Schedule tab (separate buttons, so Next never jumps songs by accident).
 *  - Schedule: tap = select (laptop preview follows), ▶ or double-tap = LIVE.
 *  - Notes: big text for the preacher / worship leader (notes, current, next).
 *  - Alert: send / hide the message ticker.
 *  - 2026-11-08 (Mira): Live tab also lists every slide of the item on air — one tap = LIVE (jump).
 *  - 2026-11-08 (Mira): Library — add songs (Hymns + My Songs) and Bible verses to the schedule, or LIVE
 *    right away; Schedule → "Ayusin" = move ↑↓ / remove items. The laptop does the change (one schedule).
 *  - 2026-11-08 (Mira): Chords — lyrics with chords for musicians (current + next), view only;
 *    Transpose / text size / chords on-off are saved on this phone.
 *  - 2026-11-17 (Jarvis): top-right menu — "Gawing screen" (this phone / tablet / TV browser shows the
 *    Projector or the Stage screen full screen, following the laptop) and "Background ng lyrics"
 *    (one schedule item or the whole schedule; the laptop does the change). Disconnect moved in there.
 * Talks to the local server (remoteServer.ts) — Server-Sent Events in, small POSTs out.
 * 2026-12-05 (Jarvis): on the live site (no local server) it talks to the ONLINE remote instead
 *   (lib/remoteCloud.ts, Firebase Realtime Database): the phone types the laptop's 8-character code,
 *   or opens the link /?remote=CODE. Same tabs and controls; only the connection is different.
 */
import React, { useCallback, useEffect, useState } from "react";
import { MoreVertical } from "lucide-react";
import type { RemoteCmd, RemoteSnapshot, RemoteLibrary, BibleLookupResult } from "../lib/remoteLink";
import { AlertTab } from "./remote/AlertTab";
import { BackgroundSheet, type UploadDone } from "./remote/BackgroundSheet";
import { ChordsTab } from "./remote/ChordsTab";
import { LibraryTab } from "./remote/LibraryTab";
import { LiveTab } from "./remote/LiveTab";
import { NotesTab } from "./remote/NotesTab";
import { PinScreen } from "./remote/PinScreen";
import { readScreen, writeScreen, enterFullscreen, leaveFullscreen, MenuSheet, RemoteScreen } from "./remote/RemoteScreen";
import type { ScreenKind } from "./remote/RemoteScreen";
import { ScheduleTab } from "./remote/ScheduleTab";
import { buzz, TABS, liveStateText } from "./remote/shared";
import type { Tab } from "./remote/shared";
import { cloudRemoteAvailable, connectCloudPhone, joinCloudCode } from "../lib/remoteCloud";
import type { CloudPhone } from "../lib/remoteCloud";
import { isValidCode, normCode } from "../lib/remoteCloudCore";

const TOKEN_KEY = "wtp-remote-token";
// 2026-12-08 (Mira): the login is remembered on this phone (localStorage), so closing the tab or the browser
// does not ask for the PIN again (Jack). The server still ends it: 24 h after login, 12 h unused, "Bagong PIN",
// or a server restart. Was sessionStorage (gone with the tab) — an old copy there is still read once.
const readToken = () => {
  try {
    return localStorage.getItem(TOKEN_KEY) || sessionStorage.getItem(TOKEN_KEY) || "";
  } catch {
    return "";
  }
};
const writeToken = (t: string) => {
  try {
    sessionStorage.removeItem(TOKEN_KEY);
    if (t) localStorage.setItem(TOKEN_KEY, t);
    else localStorage.removeItem(TOKEN_KEY);
  } catch {
    /* storage blocked — works until reload */
  }
};
type Conn = "connecting" | "online" | "reconnecting";

// 2026-12-05: online remote — the code this phone joined (this tab only, like the LAN token)
const CLOUD_KEY = "wtp-remote-cloud-code";
const readCloudCode = () => {
  try {
    return sessionStorage.getItem(CLOUD_KEY) || "";
  } catch {
    return "";
  }
};
const writeCloudCode = (c: string) => {
  try {
    if (c) sessionStorage.setItem(CLOUD_KEY, c);
    else sessionStorage.removeItem(CLOUD_KEY);
  } catch {
    /* storage blocked — works until reload */
  }
};
/** Code in the link (?remote=K7QM2XPA), "" = none. */
const linkCode = () => {
  const c = normCode(new URLSearchParams(location.search).get("remote") || "");
  return isValidCode(c) ? c : "";
};
type Mode = "detect" | "lan" | "cloud";
const MSG_CLOUD_ENDED = "The code was changed on the laptop, or the session has ended. Enter the new code.";

// 2026-12-09 (Mira): QR code on the laptop = `/?remote#pin=123456`. Read the PIN once, then take it out of the
// address bar (and this history entry) at once, so it is not left on screen, in a bookmark or in a shared link.
const takePinFromLink = (): string => {
  try {
    const m = /(?:^#|&)pin=(\d{6})(?:&|$)/.exec(window.location.hash);
    if (window.location.hash) history.replaceState(null, "", window.location.pathname + window.location.search);
    return m ? m[1] : "";
  } catch {
    return "";
  }
};

// ---------------------------------------------------------------- main
export const RemoteControl: React.FC = () => {
  const [token, setToken] = useState(readToken);
  // 2026-12-05: "lan" = local server (PIN), "cloud" = online remote (code); "detect" = finding out
  const [mode, setMode] = useState<Mode>(() => (linkCode() || readCloudCode() ? "cloud" : readToken() ? "lan" : "detect"));
  const [cloudCode, setCloudCode] = useState(() => (linkCode() && linkCode() !== readCloudCode() ? "" : readCloudCode()));
  const [phone, setPhone] = useState<CloudPhone | null>(null);
  // 2026-12-09: PIN from the QR link. Used only when this phone has no (valid) login; an old login that turns
  // out to be expired falls back to the PIN screen, which then uses it.
  const [linkPin, setLinkPin] = useState(takePinFromLink);
  const [linkScan, setLinkScan] = useState(0); // new key for the PIN screen = it tries the new PIN
  useEffect(() => {
    // QR scanned while this page is already open at the same address: only the #hash changes (no reload)
    const onHash = () => {
      const p = takePinFromLink();
      if (!p) return;
      setLinkPin(p);
      setLinkScan((n) => n + 1);
    };
    window.addEventListener("hashchange", onHash);
    return () => window.removeEventListener("hashchange", onHash);
  }, []);
  const [loginMsg, setLoginMsg] = useState("");
  const [snap, setSnap] = useState<RemoteSnapshot | null>(null);
  // 2026-11-08: song titles + Bibles from the laptop, and the latest Bible lookup answer
  const [library, setLibrary] = useState<RemoteLibrary | null>(null);
  const [lookup, setLookup] = useState<BibleLookupResult | null>(null);
  const [hostOn, setHostOn] = useState(false);
  const [conn, setConn] = useState<Conn>("connecting");
  const [tab, setTab] = useState<Tab>("live");
  const [toast, setToast] = useState("");
  const [clock, setClock] = useState("");
  const [retry, setRetry] = useState(0);
  // 2026-11-17: top-right menu, Background picker, and "Gawing screen" (remembered for this tab, so a TV that reloads stays a screen)
  const [sheet, setSheet] = useState<null | "menu" | "bg">(null);
  const [uploadDone, setUploadDone] = useState<UploadDone | null>(null); // 2026-12-08: background upload from this phone
  const [screen, setScreenState] = useState<ScreenKind | null>(readScreen);
  const setScreen = (k: ScreenKind | null) => {
    writeScreen(k);
    setScreenState(k);
    if (k) enterFullscreen();
    else leaveFullscreen();
  };

  useEffect(() => {
    document.title = "WorshipTech-Pro — Remote";
    document.documentElement.dataset.theme = "dark";
    const tick = () => setClock(new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }));
    tick();
    const t = setInterval(tick, 10000);
    return () => clearInterval(t);
  }, []);

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(""), 2500);
    return () => clearTimeout(t);
  }, [toast]);

  const logout = useCallback((msg = "") => {
    writeToken("");
    setToken("");
    // 2026-12-05: online — forget the code too
    writeCloudCode("");
    setCloudCode("");
    setSnap(null);
    setLoginMsg(msg);
  }, []);

  // 2026-12-05: which way? A local server answers /api/remote/check with JSON; the live site answers index.html.
  useEffect(() => {
    if (mode !== "detect") return;
    let stopped = false;
    fetch("/api/remote/check", { cache: "no-store" })
      .then((r) => (r.headers.get("content-type") || "").includes("json"))
      .catch(() => false)
      .then((local) => {
        if (!stopped) setMode(local || !cloudRemoteAvailable() ? "lan" : "cloud");
      });
    return () => {
      stopped = true;
    };
  }, [mode]);

  // 2026-12-05: opened from the laptop's link (?remote=CODE) — join right away, no typing
  const tryCode = useCallback(async (c: string): Promise<string | null> => {
    const err = await joinCloudCode(c);
    if (err) return err;
    writeCloudCode(c);
    setCloudCode(c);
    setLoginMsg("");
    setConn("connecting");
    try {
      history.replaceState(null, "", `${location.pathname}?remote`); // a reload uses the saved code
    } catch {
      /* ignore */
    }
    return null;
  }, []);
  useEffect(() => {
    const c = linkCode();
    if (mode !== "cloud" || !c || cloudCode) return;
    let stopped = false;
    void tryCode(c).then((err) => {
      if (!stopped && err) setLoginMsg(err);
    });
    return () => {
      stopped = true;
    };
  }, [mode, cloudCode, tryCode]);

  // 2026-12-05: online connection
  useEffect(() => {
    if (mode !== "cloud" || !cloudCode) return;
    let closed = false;
    let p: CloudPhone | null = null;
    setConn("connecting");
    connectCloudPhone(cloudCode, {
      onState: (json) => {
        try {
          setSnap(JSON.parse(json) as RemoteSnapshot);
        } catch {
          /* ignore */
        }
      },
      onLibrary: (json) => {
        try {
          setLibrary(JSON.parse(json) as RemoteLibrary);
        } catch {
          /* ignore */
        }
      },
      onLookup: (json) => {
        try {
          setLookup(JSON.parse(json) as BibleLookupResult);
        } catch {
          /* ignore */
        }
      },
      onHost: setHostOn,
      onConn: (on) => setConn(on ? "online" : "reconnecting"),
      onLogout: () => logout(MSG_CLOUD_ENDED),
    })
      .then((x) => {
        if (closed) return x.close(false);
        p = x;
        setPhone(x);
      })
      .catch(() => {
        if (!closed) setConn("reconnecting");
      });
    return () => {
      closed = true;
      p?.close(false);
      setPhone(null);
    };
  }, [mode, cloudCode, logout]);

  // live connection
  useEffect(() => {
    if (mode !== "lan" || !token) return;
    let stopped = false;
    let again: ReturnType<typeof setTimeout> | null = null;
    const es = new EventSource(`/api/remote/events?token=${encodeURIComponent(token)}`);
    es.onopen = () => setConn("online");
    es.onmessage = (e) => {
      try {
        const m = JSON.parse(e.data);
        if (m.type === "state") setSnap(m.state as RemoteSnapshot);
        else if (m.type === "library") setLibrary(m.library as RemoteLibrary);
        else if (m.type === "lookup") setLookup(m.result as BibleLookupResult);
        else if (m.type === "host") setHostOn(!!m.connected);
        else if (m.type === "upload-done" && typeof m.id === "string")
          setUploadDone({ id: m.id, mediaId: typeof m.mediaId === "string" ? m.mediaId : undefined, error: typeof m.error === "string" ? m.error : undefined });
        // 2026-12-02 (Jarvis): reason "expired" = the login is over 24 h old (or the oldest of 50)
        else if (m.type === "logout")
          logout(m.reason === "expired" ? "Your login expired. Enter the PIN again." : "The PIN was changed on the laptop. Enter the new PIN.");
      } catch {
        /* ignore */
      }
    };
    es.onerror = async () => {
      if (stopped) return;
      setConn("reconnecting");
      if (es.readyState !== EventSource.CLOSED) return; // the browser retries by itself
      // closed for good (e.g. 401 after the server restarted) — find out why
      try {
        const r = await fetch(`/api/remote/check?token=${encodeURIComponent(token)}`, { cache: "no-store" });
        if (stopped) return;
        if (r.status === 401) return logout("Your login expired, or the laptop restarted or changed its PIN. Enter the PIN again.");
      } catch {
        /* laptop not reachable yet */
      }
      again = setTimeout(() => setRetry((n) => n + 1), 2000);
    };
    return () => {
      stopped = true;
      if (again) clearTimeout(again);
      es.close();
    };
  }, [mode, token, retry, logout]);

  const cmd = useCallback(
    async (c: RemoteCmd) => {
      buzz();
      // 2026-12-05: online remote
      if (mode === "cloud") {
        if (!phone) return setToast("Still connecting…");
        const r = await phone.send(c);
        if (r === "rate") setToast("One moment, slow down 🙂");
        else if (r === "error") setToast("That did not go through. Is there internet?");
        else if (r === "ok" && !hostOn) setToast("Open the Simulator on the laptop.");
        return;
      }
      try {
        const r = await fetch("/api/remote/cmd", {
          method: "POST",
          headers: { "Content-Type": "application/json", "X-Remote-Token": token },
          body: JSON.stringify({ cmd: c }),
        });
        if (r.status === 401) return logout("Please log in again (PIN).");
        if (r.status === 409) return setToast("Open the Simulator on the laptop.");
        if (r.status === 429) return setToast("One moment, slow down 🙂");
        if (!r.ok) setToast("That did not go through. Please try again.");
      } catch {
        setToast("Could not reach the laptop.");
      }
    },
    [mode, phone, hostOn, token, logout],
  );

  // 2026-12-05: still finding out which way (a fraction of a second)
  if (mode === "detect") return <div className="min-h-dvh bg-canvas" />;
  if (mode === "cloud" ? !cloudCode : !token)
    return (
      <PinScreen
        key={`${mode}|${loginMsg}|${linkScan}`}
        message={loginMsg}
        onCode={mode === "cloud" ? tryCode : undefined}
        autoPin={linkPin}
        onAutoPinUsed={() => setLinkPin("")}
        onToken={(t) => {
          writeToken(t);
          setToken(t);
          setLoginMsg("");
          setConn("connecting");
        }}
      />
    );

  const live = snap?.live;
  const status =
    conn !== "online"
      ? { dot: "bg-warn", text: conn === "connecting" ? "Connecting…" : "Reconnecting…" }
      : !hostOn
        ? { dot: "bg-warn", text: "Open the Simulator on the laptop" }
        : { dot: "bg-ok", text: "Connected" };
  const disabled = conn !== "online" || !hostOn || !snap;
  const liveOnAir = !!live && live.isLive && !live.isBlackout;

  return (
    <div className="flex h-dvh flex-col overflow-hidden bg-canvas font-sans text-fg">
      {/* top bar — 2026-11-16 (Sanctuary): small status line, serif title of the tab, ON AIR pill (mockup) */}
      <header className="flex shrink-0 items-center gap-3 px-5 pb-2 pt-[max(1.25rem,env(safe-area-inset-top))]">
        <div className="min-w-0 flex-1">
          <div className="flex min-w-0 items-center gap-1.5 text-xs text-fg-muted" role="status" data-testid="remote-status">
            <span className={`h-1.5 w-1.5 shrink-0 rounded-full ${status.dot}`} />
            <span className="truncate">Remote · {status.text}</span>
            <span className="shrink-0 font-mono tabular-nums text-fg-subtle">· {clock}</span>
          </div>
          <h1 className="font-display text-[26px] font-medium leading-tight tracking-tight">{TABS.find(([id]) => id === tab)?.[1]}</h1>
        </div>
        {live && (
          <span
            className={`inline-flex shrink-0 items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-bold uppercase tracking-[0.06em] ${
              liveOnAir ? "bg-live-soft text-live-text" : "bg-surface-3 text-fg-muted"
            }`}
            data-testid="remote-state"
          >
            <span className={`h-[7px] w-[7px] rounded-full ${liveOnAir ? "bg-live" : "bg-fg-subtle"}`} />
            {liveStateText(live)}
          </span>
        )}
        {/* 2026-11-17: menu = Gawing screen / Background / Disconnect (Disconnect used to be this button) */}
        <button onClick={() => setSheet("menu")} className="btn btn-ghost btn-icon touch-44 -mr-2 shrink-0 text-fg-muted" aria-label="Menu" title="Menu" aria-haspopup="dialog" data-testid="remote-menu">
          <MoreVertical className="h-5 w-5" />
        </button>
      </header>

      <main className="min-h-0 flex-1 overflow-y-auto">
        {!snap ? (
          <p className="p-6 text-center text-sm text-fg-muted">{hostOn ? "Waiting for the laptop's screen…" : "Open the Simulator tab on the laptop. (The phone remote needs a Basic or Pro plan.)"}</p>
        ) : tab === "live" ? (
          <LiveTab snap={snap} cmd={cmd} disabled={disabled} />
        ) : tab === "schedule" ? (
          <ScheduleTab snap={snap} cmd={cmd} disabled={disabled} onAdd={() => setTab("library")} library={library} />
        ) : tab === "library" ? (
          <LibraryTab library={library} lookup={lookup} cmd={cmd} disabled={disabled} toast={setToast} />
        ) : tab === "chords" ? (
          <ChordsTab snap={snap} />
        ) : tab === "notes" ? (
          <NotesTab snap={snap} clock={clock} />
        ) : (
          <AlertTab snap={snap} cmd={cmd} disabled={disabled} />
        )}
      </main>

      {toast && (
        <div role="status" className="pointer-events-none fixed inset-x-4 bottom-24 z-[60] rounded-lg bg-fg px-3 py-2 text-center text-sm text-canvas shadow-lg">
          {toast}
        </div>
      )}

      {sheet === "menu" && (
        <MenuSheet
          onClose={() => setSheet(null)}
          onScreen={(k) => {
            setSheet(null);
            setScreen(k);
          }}
          laptopOn={!disabled}
          onOpenOnLaptop={(k) => {
            setSheet(null);
            cmd({ type: "open-output", kind: k });
            setToast(k === "main" ? "Opening on the laptop: Projector" : "Opening on the laptop: Stage monitor");
          }}
          onBackground={() => setSheet("bg")}
          onDisconnect={() => {
            setSheet(null);
            logout();
          }}
        />
      )}
      {sheet === "bg" && <BackgroundSheet snap={snap} library={library} cmd={cmd} disabled={disabled} onClose={() => setSheet(null)} token={token} uploadDone={uploadDone} />}
      {screen && <RemoteScreen kind={screen} live={live} waiting={status.text} connected={!disabled} onExit={() => setScreen(null)} />}

      {/* bottom tabs — 2026-11-16 (Sanctuary): a floating pill with text tabs (mockup); all 6 tabs stay */}
      <nav className="shrink-0 px-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] pt-2" aria-label="Remote">
        <div className="grid grid-cols-6 gap-0.5 rounded-lg border border-line bg-surface-2 p-1 min-[375px]:gap-1 min-[375px]:p-1.5">
          {TABS.map(([id, label]) => (
            <button
              key={id}
              onClick={() => setTab(id)}
              aria-current={tab === id ? "page" : undefined}
              className={`relative min-w-0 rounded-md px-0 py-3 text-[10px] tracking-tight transition-colors min-[375px]:text-[11px] ${tab === id ? "bg-fg font-semibold text-canvas" : "font-medium text-fg-muted active:bg-surface-3"}`}
            >
              {label}
              {id === "alert" && (live?.nurseryAlertActive || live?.stageMessageActive) && (
                <span className={`absolute right-1 top-1 h-2 w-2 rounded-full ${live.nurseryAlertActive ? "bg-live" : "bg-amber-400"}`} />
              )}
              {id === "live" && liveOnAir && <span className="absolute right-1 top-1 h-2 w-2 rounded-full bg-live" />}
            </button>
          ))}
        </div>
      </nav>
    </div>
  );
};
