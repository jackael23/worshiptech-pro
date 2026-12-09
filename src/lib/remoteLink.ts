/**
 * 2026-10-29 (Jarvis): Phone remote — shared types + the laptop ("host") side.
 * The server (remoteServer.ts) relays: phone → command → laptop Simulator, and
 * laptop → snapshot (live screen + schedule) → phones. Same WiFi, no internet needed.
 */
import { useCallback, useEffect, useRef, useState } from "react";
import type { LiveState, ScheduleItem, ResolvedTextStyle, BackgroundSettings } from "../types";
import type { BibleLookupResult } from "./bibleLookup";
import { SAMPLE_BACKGROUNDS } from "../data/easyworshipData";

export type RemoteCmd =
  | { type: "next" | "prev" | "golive" | "black" | "clear" | "logo" }
  | { type: "live" | "select"; itemId: string; slide: number }
  | { type: "alert"; text: string; show: boolean }
  // 2026-11-15 (Mira): announcement on the Stage screen (musicians only)
  | { type: "stage-msg"; text: string; show: boolean; blink: boolean }
  // 2026-11-08 (Mira): change the schedule from the phone + Bible verses (Library tab)
  | { type: "add-song"; songId: string; live: boolean }
  | { type: "remove"; itemId: string }
  | { type: "move"; itemId: string; dir: "up" | "down" }
  | { type: "bible-lookup"; reqId: string; bibleId: string; ref?: string; book?: number; chapter?: number }
  | { type: "add-verses"; bibleId: string; book: number; chapter: number; verses: number[]; live: boolean }
  // 2026-11-17 (Jarvis): lyrics background of one schedule item or of the whole schedule (bgId null = remove)
  | { type: "set-bg"; scope: "item" | "all"; itemId?: string; bgId: string | null }
  // 2026-11-22 (Mira): open the projector / Stage window on the laptop (not on the phone)
  | { type: "open-output"; kind: "main" | "stage" }
  // 2026-12-08 (Mira): edit / split ONE slide from the phone (same as ✏️ / F2 on the laptop; the laptop saves).
  // `expect` = the slide text the phone saw, so a schedule that changed meanwhile is never edited by mistake.
  | { type: "edit-slide"; itemId: string; slide: number; block: string; expect: string }
  // 2026-12-08 (Mira): text size of ONE slide from the phone's Live tab (same as the laptop's − / + per slide; 1 = 100%)
  | { type: "slide-size"; itemId: string; slide: number; scale: number }
  // 2026-12-09 (Mira): new My Song typed on the phone; the laptop saves it, then adds it to the schedule / LIVE if asked
  | { type: "new-song"; title: string; author: string; key: string; lyrics: string; then: "none" | "add" | "live" };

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
  /**
   * 2026-12-08 (Mira): what the phone's edit box starts with (the song's own lines, with [chords]).
   * Missing = this slide can't be edited (picture slide, empty slide, or an older laptop page).
   */
  edit?: { initial: string; savesTo: "song" | "item"; hasChords: boolean };
  /** 2026-12-08 (Mira): the slide's own text size (missing = 100%) — for the phone's − / + in the Live tab. */
  size?: number;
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

/** The text the phone shows for a slide (also the `expect` of "edit-slide"). */
export const remoteSlideText = (text: string | undefined) => (text || "").slice(0, 160);
/** 2026-12-08: longest slide text the phone may send back (the command body is max 4kb). */
export const REMOTE_EDIT_MAX = 3000;
/** 2026-12-09 (Mira): new song from the phone — same as MY_SONGS_LIMITS (the server checks these too). */
export const REMOTE_SONG_LIMITS = { TITLE: 120, FIELD: 80, LYRICS: 10000 };

/** Text for the phone's schedule list: no pictures, short text. `editSource` (2026-12-08) = the laptop's ✏️ source. */
export function scheduleForRemote(
  items: ScheduleItem[],
  editSource?: (item: ScheduleItem, idx: number) => RemoteSlide["edit"] | null,
): RemoteSnapshot["schedule"] {
  return items.map((it) => ({
    id: it.id,
    title: it.title.replace(/^\d+\.\s*/, ""),
    type: it.type,
    slides: it.slides.map((s, i) => {
      const edit = editSource?.(it, i);
      return {
        label: s.label,
        text: remoteSlideText(s.text),
        hasImage: !!s.image || undefined,
        size: s.sizeScale,
        edit: edit && edit.initial.length <= REMOTE_EDIT_MAX ? edit : undefined,
      };
    }),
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
 * 2026-12-08 (Mira): a phone uploaded a background — fetch it from the local server, save it in Media
 * (onUpload), then tell the server so the temp file goes and the phone hears how it ended.
 */
async function saveUpload(u: { id: string; name?: unknown; mime?: unknown }, onUpload?: (file: File) => Promise<string>) {
  const id = encodeURIComponent(u.id);
  let result: { mediaId?: string; error?: string };
  try {
    if (!onUpload) throw new Error("Hindi pa handa ang laptop. Subukan ulit.");
    const r = await fetch(`/api/remote/upload/${id}`, { cache: "no-store" });
    if (!r.ok) throw new Error("Hindi makuha ng laptop ang file. Subukan ulit.");
    const blob = await r.blob();
    const name = typeof u.name === "string" && u.name ? u.name : "Upload";
    const file = new File([blob], name, { type: typeof u.mime === "string" ? u.mime : blob.type });
    result = { mediaId: await onUpload(file) };
  } catch (e) {
    result = { error: e instanceof Error && e.message ? e.message : "Hindi na-save sa laptop." };
  }
  await fetch(`/api/remote/upload/${id}/done`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(result) }).catch(() => {});
}

/** 2026-11-16: "locked" = the account's plan has no phone remote (paid feature). */
export type RemoteAvailability = "checking" | "ready" | "not-local" | "no-server" | "locked";

export interface RemoteHost {
  availability: RemoteAvailability;
  pin: string;
  urls: string[];
  phones: number;
  /** false = another Simulator tab on this laptop is the one the phones follow. */
  active: boolean;
  publish: (snap: RemoteSnapshot) => void;
  /** 2026-11-08: song list + Bibles for the phones (sent again when it changes or when this tab takes over). */
  publishLibrary: (lib: RemoteLibrary) => void;
  /** 2026-11-08: answer to a phone's Bible lookup. */
  publishLookup: (res: BibleLookupResult) => void;
  newPin: () => Promise<void>;
  /** Makes this tab the one the phones follow. */
  takeOver: () => Promise<void>;
}

/**
 * Connects the Simulator to the local server's remote bridge.
 * onCmd is called for every command from a phone (always the latest function is used).
 * 2026-11-16: `allowed` — does the account's plan include the phone remote? (null = still
 * checking the account). Not allowed = this tab never connects to the bridge, so phones get
 * "laptop not connected" and no command reaches the Simulator.
 */
export function useRemoteHost(
  onCmd: (cmd: RemoteCmd) => void,
  allowed: boolean | null,
  /** 2026-12-08 (Mira): saves a file a phone uploaded (Media) → its media id; throws a Tagalog message. */
  onUpload?: (file: File) => Promise<string>,
): RemoteHost {
  const [availability, setAvailability] = useState<RemoteAvailability>("checking");
  const [pin, setPin] = useState("");
  const [urls, setUrls] = useState<string[]>([]);
  const [phones, setPhones] = useState(0);
  const [active, setActive] = useState(true);
  const activeRef = useRef(false); // false until the server says this tab is in charge
  const hostIdRef = useRef("");
  const onCmdRef = useRef(onCmd);
  onCmdRef.current = onCmd;
  const onUploadRef = useRef(onUpload);
  onUploadRef.current = onUpload;
  const resendRef = useRef<() => void>(() => {});

  useEffect(() => {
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
    (async () => {
      try {
        const r = await fetch("/api/remote/info", { cache: "no-store" });
        if (stopped) return;
        if (r.status === 403) return setAvailability("not-local");
        const j = r.ok && (r.headers.get("content-type") || "").includes("json") ? await r.json() : null;
        if (stopped) return;
        if (!j || typeof j.pin !== "string") return setAvailability("no-server");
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
            else if (m?.type === "upload" && m.upload && typeof m.upload.id === "string") void saveUpload(m.upload, onUploadRef.current);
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
        if (!stopped) setAvailability("no-server");
      }
    })();
    return () => {
      stopped = true;
      es?.close();
      activeRef.current = false;
    };
  }, [allowed]);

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
        fetch("/api/remote/host-state", {
          method: "POST",
          headers: { "Content-Type": "application/json", "X-Host-Id": hostIdRef.current },
          body: JSON.stringify({ ...s, live, next }),
        }).catch(() => {});
      }, 120);
    },
    [availability],
  );

  // 2026-11-08: library (titles only) — sent as its own message so the snapshot stays small
  const lastLibrary = useRef<string>("");
  const sendLibrary = useCallback(() => {
    if (!lastLibrary.current || !activeRef.current) return;
    fetch("/api/remote/host-library", {
      method: "POST",
      headers: { "Content-Type": "application/json", "X-Host-Id": hostIdRef.current },
      body: lastLibrary.current,
    }).catch(() => {});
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
    fetch("/api/remote/host-lookup", {
      method: "POST",
      headers: { "Content-Type": "application/json", "X-Host-Id": hostIdRef.current },
      body: JSON.stringify(res),
    }).catch(() => {});
  }, []);

  resendRef.current = () => {
    if (pending.current) publish(pending.current);
    sendLibrary();
  };

  const newPin = useCallback(async () => {
    try {
      const r = await fetch("/api/remote/new-pin", { method: "POST" });
      const j = await r.json();
      if (typeof j.pin === "string") setPin(j.pin);
    } catch {
      /* server gone */
    }
  }, []);

  const takeOver = useCallback(async () => {
    try {
      await fetch("/api/remote/take-over", { method: "POST", headers: { "X-Host-Id": hostIdRef.current } });
    } catch {
      /* server gone */
    }
  }, []);

  return { availability, pin, urls, phones, active, publish, publishLibrary, publishLookup, newPin, takeOver };
}
