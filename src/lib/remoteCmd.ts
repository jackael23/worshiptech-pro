/**
 * 2026-12-05 (Jarvis): phone remote commands — the type and the ONE check (cleanCmd), shared by
 * the local server (remoteServer.ts, same WiFi) and the online remote (lib/remoteCloud.ts, live
 * site). Moved here from remoteServer.ts without changing what is allowed, so both ways accept
 * exactly the same commands. Pure (no DOM / network), so the Node server can import it too.
 * 2026-12-10 (Jarvis): merge — + "edit-slide", "slide-size", "new-song" (Mira, 12-08/09; were in remoteServer.ts).
 * 2026-12-13 (Mira): + "item-look" (Itsura tab of the ✏️ edit box).
 */
import type { TextStyle } from "../types";
import { sanitizeTextStyle } from "./textStyle";

export const ALLOWED_CMDS = ["next", "prev", "golive", "black", "clear", "logo", "live", "select", "alert", "stage-msg", "add-song", "remove", "move", "reorder", "bible-lookup", "add-verses", "set-bg", "open-output", "edit-slide", "slide-size", "new-song", "item-look"] as const;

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
  // 2026-12-11 (Jarvis): drag-to-reorder — put the item at index `to` (the laptop clamps it)
  | { type: "reorder"; itemId: string; to: number }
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
  | { type: "new-song"; title: string; author: string; key: string; lyrics: string; then: "none" | "add" | "live" }
  // 2026-12-13 (Mira): look of ONE schedule item from the ✏️ edit box ("Itsura"): its background (null = none)
  // and/or its own text style (null = back to Global). A missing field = unchanged.
  | { type: "item-look"; itemId: string; bg?: string | null; style?: TextStyle | null };

/** Longest alert / stage message a phone may send. */
export const ALERT_MAX = 200;
/** 2026-12-08: one slide's text from the phone (REMOTE_EDIT_MAX in src/lib/remoteLink.ts). */
export const EDIT_MAX = 3000;
/** 2026-12-09 (Mira): a new song typed on the phone — same limits as MY_SONGS_LIMITS in src/lib/mySongsStore.ts */
export const SONG_TITLE_MAX = 120;
export const SONG_FIELD_MAX = 80;
export const SONG_LYRICS_MAX = 10000;
/**
 * Biggest command (JSON text, characters) a phone may send on the ONLINE remote.
 * 2026-12-10 (Jarvis): was 4096; "new-song" carries a whole song (10,000 characters;
 * break becomes "\\n" in JSON). Same number in database.rules.json (cmds/$id/cmd). The local server's
 * own body limit is CMD_BODY in remoteServer.ts.
 */
export const CMD_MAX_BYTES = 24000;

/** 2026-11-17: background ids — built-in "bg-…" or a Media upload "img-…" / "vid-…" (same rule as SONG_BG_ID_RE in the app). */
export const BG_ID_RE = /^(bg|img|vid)-[\w-]{1,70}$/;
/** 2026-11-08: ids from the app (songs "song-1" / "user-…", schedule "sched-…", Bibles "KJV"). */
const ID_RE = /^[\w.:-]{1,100}$/;
const intIn = (v: unknown, min: number, max: number) => (Number.isInteger(v) && (v as number) >= min && (v as number) <= max ? (v as number) : null);

/** Validates a command from a phone; returns a clean copy or null. */
export function cleanCmd(raw: unknown): RemoteCmd | null {
  if (!raw || typeof raw !== "object") return null;
  const c = raw as Record<string, unknown>;
  const type = c.type;
  if (typeof type !== "string" || !(ALLOWED_CMDS as readonly string[]).includes(type)) return null;
  if (type === "live" || type === "select") {
    if (typeof c.itemId !== "string" || c.itemId.length > 100) return null;
    const slide = Number(c.slide);
    if (!Number.isInteger(slide) || slide < 0 || slide > 10000) return null;
    return { type, itemId: c.itemId, slide };
  }
  if (type === "alert") {
    if (typeof c.text !== "string") return null;
    return { type, text: c.text.slice(0, ALERT_MAX), show: c.show === true };
  }
  // 2026-11-15 (Mira): Stage screen announcement (musicians only)
  if (type === "stage-msg") {
    if (typeof c.text !== "string") return null;
    return { type, text: c.text.slice(0, ALERT_MAX), show: c.show === true, blink: c.blink === true };
  }
  // 2026-11-08 (Mira): schedule + Bible commands
  if (type === "add-song") {
    if (typeof c.songId !== "string" || !ID_RE.test(c.songId)) return null;
    return { type, songId: c.songId, live: c.live === true };
  }
  if (type === "remove") {
    if (typeof c.itemId !== "string" || !ID_RE.test(c.itemId)) return null;
    return { type, itemId: c.itemId };
  }
  if (type === "move") {
    if (typeof c.itemId !== "string" || !ID_RE.test(c.itemId) || (c.dir !== "up" && c.dir !== "down")) return null;
    return { type, itemId: c.itemId, dir: c.dir };
  }
  if (type === "reorder") {
    const to = intIn(c.to, 0, 10000);
    if (typeof c.itemId !== "string" || !ID_RE.test(c.itemId) || to === null) return null;
    return { type, itemId: c.itemId, to };
  }
  if (type === "bible-lookup") {
    if (typeof c.reqId !== "string" || !/^[\w-]{1,40}$/.test(c.reqId)) return null;
    if (typeof c.bibleId !== "string" || !ID_RE.test(c.bibleId)) return null;
    if (typeof c.ref === "string" && c.ref.trim()) return { type, reqId: c.reqId, bibleId: c.bibleId, ref: c.ref.slice(0, 60) };
    const book = intIn(c.book, 0, 65);
    const chapter = intIn(c.chapter, 1, 150);
    if (book === null || chapter === null) return null;
    return { type, reqId: c.reqId, bibleId: c.bibleId, book, chapter };
  }
  if (type === "add-verses") {
    if (typeof c.bibleId !== "string" || !ID_RE.test(c.bibleId)) return null;
    const book = intIn(c.book, 0, 65);
    const chapter = intIn(c.chapter, 1, 150);
    if (book === null || chapter === null || !Array.isArray(c.verses) || c.verses.length === 0 || c.verses.length > 200) return null;
    const verses = c.verses.map((v) => intIn(v, 1, 200));
    if (verses.some((v) => v === null)) return null;
    return { type, bibleId: c.bibleId, book, chapter, verses: verses as number[], live: c.live === true };
  }
  // 2026-11-17: lyrics background from the phone (null = remove it)
  if (type === "set-bg") {
    const bgId = c.bgId === null ? null : typeof c.bgId === "string" && BG_ID_RE.test(c.bgId) ? c.bgId : undefined;
    if (bgId === undefined) return null;
    if (c.scope === "all") return { type, scope: "all", bgId };
    if (c.scope !== "item" || typeof c.itemId !== "string" || !ID_RE.test(c.itemId)) return null;
    return { type, scope: "item", itemId: c.itemId, bgId };
  }
  // 2026-11-22 (Mira): open the projector / Stage window ON THE LAPTOP from the phone
  if (type === "open-output") {
    if (c.kind !== "main" && c.kind !== "stage") return null;
    return { type, kind: c.kind };
  }
  // 2026-12-08 (Mira): edit / split one slide from the phone — the laptop checks `expect` and saves
  if (type === "edit-slide") {
    if (typeof c.itemId !== "string" || !ID_RE.test(c.itemId)) return null;
    const slide = intIn(c.slide, 0, 10000);
    if (slide === null || typeof c.block !== "string" || typeof c.expect !== "string") return null;
    if (!c.block.trim() || c.block.length > EDIT_MAX || c.expect.length > 200) return null;
    return { type, itemId: c.itemId, slide, block: c.block, expect: c.expect };
  }
  // 2026-12-08 (Mira): text size of one slide (0.5–2 = SCALE_MIN / SCALE_MAX in src/lib/textStyle.ts; the laptop rounds it)
  if (type === "slide-size") {
    if (typeof c.itemId !== "string" || !ID_RE.test(c.itemId)) return null;
    const slide = intIn(c.slide, 0, 10000);
    const scale = Number(c.scale);
    if (slide === null || !Number.isFinite(scale) || scale < 0.5 || scale > 2) return null;
    return { type, itemId: c.itemId, slide, scale };
  }
  // 2026-12-09 (Mira): new My Song typed on the phone (the laptop saves it; "add" / "live" = also put it in the schedule)
  if (type === "new-song") {
    if (typeof c.title !== "string" || typeof c.lyrics !== "string") return null;
    const title = c.title.trim();
    const lyrics = c.lyrics.replace(/\r\n?/g, "\n");
    if (!title || title.length > SONG_TITLE_MAX || !lyrics.trim() || lyrics.length > SONG_LYRICS_MAX) return null;
    const field = (v: unknown) => (typeof v === "string" ? v.trim().slice(0, SONG_FIELD_MAX) : "");
    const then = c.then === "add" || c.then === "live" ? c.then : "none";
    return { type, title, author: field(c.author), key: field(c.key), lyrics, then };
  }
  // 2026-12-13 (Mira): Itsura — background id (same rule as set-bg) and/or a text style (repaired like a saved one)
  if (type === "item-look") {
    if (typeof c.itemId !== "string" || !ID_RE.test(c.itemId)) return null;
    const out: { type: "item-look"; itemId: string; bg?: string | null; style?: TextStyle | null } = { type, itemId: c.itemId };
    if ("bg" in c) {
      if (c.bg === null) out.bg = null;
      else if (typeof c.bg === "string" && BG_ID_RE.test(c.bg)) out.bg = c.bg;
      else return null;
    }
    if ("style" in c) {
      if (c.style === null) out.style = null;
      else if (c.style && typeof c.style === "object") out.style = sanitizeTextStyle(c.style);
      else return null;
    }
    if (out.bg === undefined && out.style === undefined) return null;
    return out;
  }
  return { type } as RemoteCmd;
}
