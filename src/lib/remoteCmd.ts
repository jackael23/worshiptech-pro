/**
 * 2026-12-05 (Jarvis): phone remote commands — the type and the ONE check (cleanCmd), shared by
 * the local server (remoteServer.ts, same WiFi) and the online remote (lib/remoteCloud.ts, live
 * site). Moved here from remoteServer.ts without changing what is allowed, so both ways accept
 * exactly the same commands. Pure (no DOM / network), so the Node server can import it too.
 */

export const ALLOWED_CMDS = ["next", "prev", "golive", "black", "clear", "logo", "live", "select", "alert", "stage-msg", "add-song", "remove", "move", "bible-lookup", "add-verses", "set-bg", "open-output"] as const;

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
  | { type: "open-output"; kind: "main" | "stage" };

/** Longest alert / stage message a phone may send. */
export const ALERT_MAX = 200;
/** Biggest command (JSON) a phone may send — same as the local server's body limit. */
export const CMD_MAX_BYTES = 4096;

/** 2026-11-17: background ids — built-in "bg-…" or a Media upload "img-…" / "vid-…" (same rule as SONG_BG_ID_RE in the app). */
const BG_ID_RE = /^(bg|img|vid)-[\w-]{1,70}$/;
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
  return { type } as RemoteCmd;
}
