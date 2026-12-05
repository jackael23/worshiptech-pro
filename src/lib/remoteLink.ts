/**
 * 2026-10-29 (Jarvis): Phone remote — shared types + the laptop ("host") side.
 * The server (remoteServer.ts) relays: phone → command → laptop Simulator, and
 * laptop → snapshot (live screen + schedule) → phones. Same WiFi, no internet needed.
 * 2026-12-05: on the live site (no local server) the same messages go through the online remote
 * (remoteCloud.ts, Firebase Realtime Database) instead.
 */
import { useCallback, useEffect, useRef, useState } from "react";
import type { LiveState, ScheduleItem, ResolvedTextStyle, BackgroundSettings } from "../types";
import type { BibleLookupResult } from "./bibleLookup";
import { SAMPLE_BACKGROUNDS } from "../data/easyworshipData";
// 2026-12-05 (Jarvis): online remote (live site) — see remoteCloud.ts
import { useAuth } from "./auth";
import { CloudRemoteError, cloudRemoteAvailable, startCloudHost } from "./remoteCloud";
import type { CloudHost } from "./remoteCloud";
import { remoteLinkFor } from "./remoteCloudCore";

// 2026-12-05 (Jarvis): the command type now lives in remoteCmd.ts (shared with the local server and the online remote).
import type { RemoteCmd } from "./remoteCmd";
export type { RemoteCmd };

/** 2026-11-17: one background the phone can pick — built-in ("bg-…", drawn from `css`) or a Media upload (tiny `thumb`). */
export interface RemoteBackground {
  id: string;
  name: string;
  kind: "built-in" | "image" | "video";
  css?: string;
  thumb?: string;
}

/** 2026-11-08: song titles + installed Bibles for the phone's Library tab (no lyrics — they stay on the laptop). */
export interface RemoteLibrary {
  songs: { id: string; title: string; author?: string; key?: string; chords: boolean; mine: boolean; slides: number }[];
  bibles: { id: string; name: string; shortName: string; language: string }[];
  /** 2026-11-17: backgrounds for the phone's Background picker (missing = an older laptop page). */
  backgrounds?: RemoteBackground[];
}
export type { BibleLookupResult };

export interface RemoteSlide {
  label: string;
  text: string;
  hasImage?: boolean;
}

export interface RemoteSnapshot {
  live: LiveState;
  /** Next slide of the item on air (for the phone's "Next" preview). */
  next?: { label: string; text: string; image?: string; background?: string; textColor?: string; textStyle?: ResolvedTextStyle; bgSettings?: BackgroundSettings } | null;
  selected: { itemId: string | null; slide: number };
  /** `bg` (2026-11-17) = id of the item's background when it is one from the picker list. */
  schedule: { id: string; title: string; type: ScheduleItem["type"]; slides: RemoteSlide[]; bg?: string }[];
  /** 2026-11-17: id of the whole-schedule background (null = none). */
  allBg?: string | null;
}

// ---------- pictures: phones get small copies (PowerPoint slides can be several MB) ----------

const DATA_URL_RE = /data:image\/[a-zA-Z+.-]+;base64,[A-Za-z0-9+/=]+/g;
const SMALL_ENOUGH = 60_000; // characters
const shrinkCache = new Map<string, Promise<string>>();

function shrinkOne(src: string, maxW = 480): Promise<string> {
  if (src.length <= SMALL_ENOUGH || typeof document === "undefined") return Promise.resolve(src);
  const hit = shrinkCache.get(src);
  if (hit) return hit;
  const p = new Promise<string>((resolve) => {
    const img = new Image();
    img.onload = () => {
      try {
        const scale = Math.min(1, maxW / (img.naturalWidth || maxW));
        const c = document.createElement("canvas");
        c.width = Math.max(1, Math.round((img.naturalWidth || maxW) * scale));
        c.height = Math.max(1, Math.round((img.naturalHeight || maxW * 0.5625) * scale));
        const ctx = c.getContext("2d");
        if (!ctx) return resolve("");
        ctx.fillStyle = "#000";
        ctx.fillRect(0, 0, c.width, c.height);
        ctx.drawImage(img, 0, 0, c.width, c.height);
        resolve(c.toDataURL("image/jpeg", 0.72));
      } catch {
        resolve("");
      }
    };
    img.onerror = () => resolve("");
    img.src = src;
  });
  if (shrinkCache.size > 40) shrinkCache.delete(shrinkCache.keys().next().value as string);
  shrinkCache.set(src, p);
  return p;
}

/** Shrinks every data: picture inside a string (a plain data URL or a CSS background). */
export async function shrinkPictures(s: string | undefined): Promise<string | undefined> {
  if (!s || s.length <= SMALL_ENOUGH) return s;
  const found = s.match(DATA_URL_RE) || [];
  let out = s;
  for (const d of found) out = out.replace(d, (await shrinkOne(d)) || "");
  return out;
}

/** Text for the phone's schedule list: no pictures, short text. */
export function scheduleForRemote(items: ScheduleItem[]): RemoteSnapshot["schedule"] {
  return items.map((it) => ({
    id: it.id,
    title: it.title.replace(/^\d+\.\s*/, ""),
    type: it.type,
    slides: it.slides.map((s) => ({ label: s.label, text: (s.text || "").slice(0, 160), hasImage: !!s.image || undefined })),
    bg: backgroundIdOf(it),
  }));
}

/** 2026-11-17: which picker background an item uses — a Media upload's id, or the built-in one with the same CSS. */
export function backgroundIdOf(it: Pick<ScheduleItem, "background" | "bgMediaId">): string | undefined {
  if (!it.background) return undefined;
  return it.bgMediaId || SAMPLE_BACKGROUNDS.find((b) => b.css === it.background)?.id;
}

/** 2026-11-17: a very small JPEG (data URL) of a picture, for the phone's background picker. "" = could not read it. */
const tinyCache = new Map<string, Promise<string>>();
export function tinyPicture(src: string, w = 192, h = 108): Promise<string> {
  if (typeof document === "undefined") return Promise.resolve("");
  const hit = tinyCache.get(src);
  if (hit) return hit;
  const p = new Promise<string>((resolve) => {
    const img = new Image();
    img.onload = () => {
      try {
        const c = document.createElement("canvas");
        c.width = w;
        c.height = h;
        const ctx = c.getContext("2d");
        if (!ctx) return resolve("");
        // "cover": fill the tile, cut what does not fit
        const s = Math.max(w / (img.naturalWidth || w), h / (img.naturalHeight || h));
        const dw = (img.naturalWidth || w) * s;
        const dh = (img.naturalHeight || h) * s;
        ctx.fillStyle = "#000";
        ctx.fillRect(0, 0, w, h);
        ctx.drawImage(img, (w - dw) / 2, (h - dh) / 2, dw, dh);
        resolve(c.toDataURL("image/jpeg", 0.6));
      } catch {
        resolve("");
      }
    };
    img.onerror = () => resolve("");
    img.src = src;
  });
  if (tinyCache.size > 200) tinyCache.delete(tinyCache.keys().next().value as string);
  tinyCache.set(src, p);
  return p;
}

// ---------- laptop side ----------

/**
 * 2026-11-16: "locked" = the account's plan has no phone remote (paid feature).
 * 2026-12-05: "cloud-off" = no local server here (live site), but the ONLINE remote can be turned on.
 */
export type RemoteAvailability = "checking" | "ready" | "not-local" | "no-server" | "locked" | "cloud-off";
/** 2026-12-05: "lan" = local server, same WiFi (PIN); "cloud" = online remote on the live site (room code). */
export type RemoteMode = "lan" | "cloud";

export interface RemoteHost {
  availability: RemoteAvailability;
  mode: RemoteMode;
  pin: string;
  urls: string[];
  /** 2026-12-05: online remote — room code (8 characters) and the link for the phone ("" = off). */
  code: string;
  link: string;
  /** 2026-12-05: why the online remote could not start ("" = no problem). */
  cloudError: string;
  phones: number;
  /** false = another Simulator tab on this laptop is the one the phones follow. */
  active: boolean;
  publish: (snap: RemoteSnapshot) => void;
  /** 2026-11-08: song list + Bibles for the phones (sent again when it changes or when this tab takes over). */
  publishLibrary: (lib: RemoteLibrary) => void;
  /** 2026-11-08: answer to a phone's Bible lookup. */
  publishLookup: (res: BibleLookupResult) => void;
  /** LAN: new PIN. Online: new code. Either way every phone is logged out. */
  newPin: () => Promise<void>;
  /** Makes this tab the one the phones follow. */
  takeOver: () => Promise<void>;
  /** 2026-12-05: turn the online remote on / off (remembered on this laptop for this account). */
  startCloud: () => void;
  stopCloud: () => Promise<void>;
}

// 2026-12-05: online remote memory per account (shared by the tabs of this browser)
const cloudKey = (uid: string) => `wtp-cloud-remote:${uid}`;
function readCloud(uid: string): { on: boolean; code: string } {
  try {
    const v = JSON.parse(localStorage.getItem(cloudKey(uid)) || "null");
    return { on: v?.on === true, code: typeof v?.code === "string" ? v.code : "" };
  } catch {
    return { on: false, code: "" };
  }
}
function writeCloud(uid: string, v: { on: boolean; code: string } | null) {
  try {
    if (v) localStorage.setItem(cloudKey(uid), JSON.stringify(v));
    else localStorage.removeItem(cloudKey(uid));
  } catch {
    /* storage blocked — works until reload */
  }
}

interface Sender {
  state: (body: string) => void;
  library: (body: string) => void;
  lookup: (body: string) => void;
}

/**
 * Connects the Simulator to the local server's remote bridge.
 * onCmd is called for every command from a phone (always the latest function is used).
 * 2026-11-16: `allowed` — does the account's plan include the phone remote? (null = still
 * checking the account). Not allowed = this tab never connects to the bridge, so phones get
 * "laptop not connected" and no command reaches the Simulator.
 * 2026-12-05: no local server (live site) + a Realtime Database URL in the build → the online
 * remote (lib/remoteCloud.ts) instead, after "I-on". Everything that publishes stays the same:
 * only where the messages go changes (Sender).
 */
export function useRemoteHost(onCmd: (cmd: RemoteCmd) => void, allowed: boolean | null): RemoteHost {
  const [availability, setAvailability] = useState<RemoteAvailability>("checking");
  const [mode, setMode] = useState<RemoteMode>("lan");
  const [pin, setPin] = useState("");
  const [urls, setUrls] = useState<string[]>([]);
  const [phones, setPhones] = useState(0);
  const [active, setActive] = useState(true);
  const activeRef = useRef(false); // false until the server says this tab is in charge
  const hostIdRef = useRef("");
  const onCmdRef = useRef(onCmd);
  onCmdRef.current = onCmd;
  const resendRef = useRef<() => void>(() => {});
  const lanPost = (path: string) => (body: string) => {
    fetch(path, {
      method: "POST",
      headers: { "Content-Type": "application/json", "X-Host-Id": hostIdRef.current },
      body,
    }).catch(() => {});
  };
  const lanSender: Sender = { state: lanPost("/api/remote/host-state"), library: lanPost("/api/remote/host-library"), lookup: lanPost("/api/remote/host-lookup") };
  const senderRef = useRef<Sender>(lanSender);
  // 2026-12-05: online remote
  const uid = useAuth().uid;
  const [code, setCode] = useState("");
  const [cloudError, setCloudError] = useState("");
  const [cloudWanted, setCloudWanted] = useState(false);
  const [cloudRestart, setCloudRestart] = useState(0);
  const cloudRef = useRef<CloudHost | null>(null);
  const tabId = useRef(Math.random().toString(36).slice(2, 12) + Date.now().toString(36)).current;

  useEffect(() => {
    setMode("lan"); // decided again below
    senderRef.current = lanSender;
    if (!allowed) {
      setAvailability(allowed === null ? "checking" : "locked");
      setPin("");
      setUrls([]);
      setPhones(0);
      setActive(true);
      return;
    }
    setAvailability("checking");
    let es: EventSource | null = null;
    let stopped = false;
    // 2026-12-05: no local server → the online remote, when this build has it
    const noServer = () => {
      if (cloudRemoteAvailable()) {
        setMode("cloud");
        setAvailability("cloud-off");
      } else setAvailability("no-server");
    };
    (async () => {
      try {
        const r = await fetch("/api/remote/info", { cache: "no-store" });
        if (stopped) return;
        if (r.status === 403) return setAvailability("not-local");
        const j = r.ok && (r.headers.get("content-type") || "").includes("json") ? await r.json() : null;
        if (stopped) return;
        if (!j || typeof j.pin !== "string") return noServer();
        setPin(j.pin);
        setUrls(Array.isArray(j.urls) ? j.urls : []);
        setPhones(Number(j.remotes) || 0);
        setAvailability("ready");
        es = new EventSource("/api/remote/host-events");
        // (re)connected — e.g. after the server restarted: new PIN, and phones need the screen again
        es.onopen = () => {
          activeRef.current = false; // wait for the server's "role" message (new host id)
          fetch("/api/remote/info", { cache: "no-store" })
            .then((x) => (x.ok ? x.json() : null))
            .then((k) => {
              if (stopped || !k || typeof k.pin !== "string") return;
              setPin(k.pin);
              setUrls(Array.isArray(k.urls) ? k.urls : []);
            })
            .catch(() => {});
          resendRef.current();
        };
        es.onmessage = (e) => {
          try {
            const m = JSON.parse(e.data);
            if (m?.type === "cmd" && m.cmd) onCmdRef.current(m.cmd as RemoteCmd);
            else if (m?.type === "remotes") setPhones(Number(m.count) || 0);
            else if (m?.type === "role") {
              hostIdRef.current = String(m.hostId || "");
              const was = activeRef.current;
              activeRef.current = m.active === true;
              setActive(activeRef.current);
              if (activeRef.current && !was) resendRef.current(); // phones need this tab's schedule
            }
          } catch {
            /* ignore bad message */
          }
        };
      } catch {
        if (!stopped) noServer();
      }
    })();
    return () => {
      stopped = true;
      es?.close();
      activeRef.current = false;
    };
  }, [allowed]);

  // 2026-12-05: the online remote's on/off is remembered per account (all tabs of this browser follow it)
  useEffect(() => {
    if (!uid) return setCloudWanted(false);
    setCloudWanted(readCloud(uid).on);
    const onStorage = (e: StorageEvent) => {
      if (e.key !== cloudKey(uid)) return;
      const v = readCloud(uid);
      setCloudWanted(v.on);
      if (v.on && cloudRef.current && v.code && v.code !== cloudRef.current.code) setCloudRestart((n) => n + 1); // another tab made a new code
    };
    window.addEventListener("storage", onStorage);
    return () => window.removeEventListener("storage", onStorage);
  }, [uid]);

  // 2026-12-05: online session while turned on
  useEffect(() => {
    if (mode !== "cloud" || !allowed || !uid || !cloudWanted) {
      if (mode === "cloud" && allowed) {
        setAvailability("cloud-off");
        setCode("");
        setPhones(0);
      }
      return;
    }
    let stopped = false;
    let host: CloudHost | null = null;
    setAvailability("checking");
    setCloudError("");
    activeRef.current = false;
    startCloudHost({
      code: readCloud(uid).code,
      tabId,
      events: {
        onCmd: (cmd) => {
          if (!stopped) onCmdRef.current(cmd);
        },
        onPhones: (n) => {
          if (!stopped) setPhones(n);
        },
        onActive: (on) => {
          if (stopped) return;
          const was = activeRef.current;
          activeRef.current = on;
          setActive(on);
          if (on && !was) resendRef.current(); // phones need this tab's schedule
        },
        onEnded: (reason) => {
          if (stopped) return;
          if (reason === "expired") {
            // only the tab in charge renews (the other tabs then see "gone" and follow its new code)
            if (!activeRef.current || !host) return;
            const old = host;
            writeCloud(uid, { on: readCloud(uid).on, code: "" });
            void old.stop(true).then(() => setCloudRestart((n) => n + 1));
            return;
          }
          // "gone": maybe another tab made a new code — give it a moment to save it, then follow it
          setTimeout(() => {
            if (stopped) return;
            const saved = readCloud(uid);
            if (saved.code === host?.code) writeCloud(uid, { on: saved.on, code: "" });
            setCloudRestart((n) => n + 1);
          }, 2500);
        },
      },
    })
      .then((h) => {
        if (stopped) return void h.stop(false);
        host = h;
        cloudRef.current = h;
        writeCloud(uid, { on: true, code: h.code });
        senderRef.current = { state: h.publishState, library: h.publishLibrary, lookup: h.publishLookup };
        setCode(h.code);
        setAvailability("ready");
      })
      .catch((e: unknown) => {
        if (stopped) return;
        setCloudError(e instanceof CloudRemoteError ? e.message : "Hindi ma-on ang online remote. Subukan ulit.");
        setCloudWanted(false);
        setAvailability("cloud-off");
      });
    return () => {
      stopped = true;
      activeRef.current = false;
      senderRef.current = lanSender;
      if (cloudRef.current === host) cloudRef.current = null;
      void host?.stop(false);
    };
  }, [mode, allowed, uid, cloudWanted, cloudRestart]);

  // Snapshots: debounced, pictures shrunk, only the latest one is sent.
  const pending = useRef<RemoteSnapshot | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const seq = useRef(0);
  const publish = useCallback(
    (snap: RemoteSnapshot) => {
      if (availability !== "ready") return;
      pending.current = snap;
      if (timer.current) clearTimeout(timer.current);
      timer.current = setTimeout(async () => {
        const s = pending.current;
        if (!s || !activeRef.current) return; // another tab is in charge
        const my = ++seq.current;
        const live = {
          ...s.live,
          currentSlideImage: await shrinkPictures(s.live.currentSlideImage),
          backgroundMediaUrl: await shrinkPictures(s.live.backgroundMediaUrl),
          // 2026-11-05: the phone shows the video's poster (backgroundMediaUrl) — the video stays on the laptop
          backgroundVideoId: undefined,
          // 2026-11-06: same for a custom Logo screen (small picture / poster, no video)
          logoBackground: await shrinkPictures(s.live.logoBackground),
          logoVideoId: undefined,
        };
        const next = s.next
          ? { ...s.next, image: await shrinkPictures(s.next.image), background: await shrinkPictures(s.next.background) }
          : s.next;
        if (my !== seq.current) return; // a newer snapshot is on its way
        senderRef.current.state(JSON.stringify({ ...s, live, next }));
      }, 120);
    },
    [availability],
  );

  // 2026-11-08: library (titles only) — sent as its own message so the snapshot stays small
  const lastLibrary = useRef<string>("");
  const sendLibrary = useCallback(() => {
    if (!lastLibrary.current || !activeRef.current) return;
    senderRef.current.library(lastLibrary.current);
  }, []);
  const publishLibrary = useCallback(
    (lib: RemoteLibrary) => {
      if (availability !== "ready") return;
      const json = JSON.stringify(lib);
      if (json === lastLibrary.current) return;
      lastLibrary.current = json;
      sendLibrary();
    },
    [availability, sendLibrary],
  );
  const publishLookup = useCallback((res: BibleLookupResult) => {
    if (!activeRef.current) return;
    senderRef.current.lookup(JSON.stringify(res));
  }, []);

  resendRef.current = () => {
    if (pending.current) publish(pending.current);
    sendLibrary();
  };

  const newPin = useCallback(async () => {
    // 2026-12-05: online — delete this session (phones are logged out) and make a new code
    if (mode === "cloud") {
      const h = cloudRef.current;
      if (!uid || !h) return;
      writeCloud(uid, { on: true, code: "" });
      cloudRef.current = null;
      await h.stop(true);
      setCloudRestart((n) => n + 1);
      return;
    }
    try {
      const r = await fetch("/api/remote/new-pin", { method: "POST" });
      const j = await r.json();
      if (typeof j.pin === "string") setPin(j.pin);
    } catch {
      /* server gone */
    }
  }, [mode, uid]);

  const takeOver = useCallback(async () => {
    if (mode === "cloud") return cloudRef.current?.takeOver();
    try {
      await fetch("/api/remote/take-over", { method: "POST", headers: { "X-Host-Id": hostIdRef.current } });
    } catch {
      /* server gone */
    }
  }, [mode]);

  const startCloud = useCallback(() => {
    if (!uid) return setCloudError("Mag-login muna sa account (Google o email) para sa online remote.");
    setCloudError("");
    writeCloud(uid, { on: true, code: readCloud(uid).code });
    setCloudWanted(true);
  }, [uid]);

  const stopCloud = useCallback(async () => {
    const h = cloudRef.current;
    cloudRef.current = null;
    if (uid) writeCloud(uid, null);
    setCloudWanted(false);
    await h?.stop(true);
  }, [uid]);

  const link = code && typeof location !== "undefined" ? remoteLinkFor(location.origin, code) : "";
  return { availability, mode, pin, urls, code, link, cloudError, phones, active, publish, publishLibrary, publishLookup, newPin, takeOver, startCloud, stopCloud };
}
