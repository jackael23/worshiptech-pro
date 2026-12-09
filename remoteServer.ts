/**
 * 2026-10-29 (Jarvis): Phone remote — the local server is the bridge between the laptop
 * (Simulator, "host") and phones on the same WiFi ("remotes", opened at /?remote).
 *
 *  Host (laptop) — ONLY from this computer (127.0.0.1 / ::1):
 *    GET  /api/remote/info         PIN + LAN links + how many phones are connected
 *    POST /api/remote/new-pin      new PIN; every connected phone is logged out
 *    GET  /api/remote/host-events  SSE: commands from phones + phone count + which tab is in charge
 *    POST /api/remote/host-state   snapshot (live screen + schedule) → sent to all phones
 *    POST /api/remote/take-over    this tab becomes the one the phones follow
 *  Remote (phone) — needs the PIN:
 *    POST /api/remote/login        {pin} → {token}   (limited tries per IP)
 *    GET  /api/remote/events       SSE (?token=): snapshots + whether the laptop is connected
 *    POST /api/remote/cmd          {cmd} with header X-Remote-Token
 *    GET  /api/remote/check        200 = token still valid, 401 = log in again
 *
 * Uses Server-Sent Events (plain HTTP) — no extra packages. The PIN changes every time
 * the server starts, and is only shown on the laptop (and in the server console).
 *
 * 2026-11-05: only ONE laptop tab is in charge ("active host"). Each tab keeps its own schedule
 * (browser storage), so before, the phone showed whichever tab sent last, and phone commands
 * ran in every tab. Now the newest tab takes over; snapshots from other tabs are refused (409),
 * commands go to the active tab only, and the other tabs are told so (they show a warning).
 * Header X-Host-Id = the id the tab got in its "role" message on host-events.
 *
 * 2026-11-08 (Mira): phones can change the schedule (add song / remove / move) and use the Bible.
 *    POST /api/remote/host-library  song titles + Bibles (no lyrics) → phones; kept for phones that connect later
 *    POST /api/remote/host-lookup   answer to a phone's Bible lookup → phones (they match it by reqId)
 *
 * 2026-11-17 (Jarvis): command "set-bg" — a phone picks the lyrics background of one schedule item
 *    or of the whole schedule (the list of backgrounds travels inside host-library).
 *
 * 2026-12-02 (Jarvis): phone logins (tokens) now expire. Before, a token lived until "Bagong PIN"
 *    or a server restart, and the list grew with every login. Now: 12 h with no open connection
 *    and no command → expired; 24 h after login → expired even if in use (PIN again the next day);
 *    at most 50 tokens (the oldest is dropped). An expired phone gets {type:"logout", reason:"expired"}.
 *
 * 2026-12-08 (Mira): a phone can upload a background picture / video to the laptop's Media.
 *    POST /api/remote/upload            (phone) raw file body, Content-Type = the file type, X-File-Name
 *                                       (URI-encoded) → kept in a temp file → the tab in charge gets
 *                                       {type:"upload"} on host-events → 202 {id}
 *    GET  /api/remote/upload/:id        (laptop) the file, so the tab can save it in Media (PouchDB)
 *    POST /api/remote/upload/:id/done   (laptop) {mediaId} or {error} → temp file removed → the phone
 *                                       that sent it gets {type:"upload-done", id, mediaId?, error?}
 *    Same limits as the laptop's Media tab: pictures 25 MB (the phone shrinks them first), MP4 / WebM 200 MB.
 */
import express, { Express, Request, Response } from "express";
import crypto from "crypto";
import os from "os";
import fs from "fs";
import path from "path";

const RL = {
  LOGIN_WINDOW_MS: 5 * 60 * 1000,
  LOGIN_MAX: 10, // PIN tries per IP per 5 minutes
  MAX_REMOTES: 10, // phones connected at the same time
  MAX_HOSTS: 4, // laptop tabs with the Simulator open
  CMD_PER_SEC: 20, // commands per phone per second
  STATE_BODY: "3mb", // snapshot (includes small slide pictures)
  LIBRARY_BODY: "2mb", // 2026-11-08: song titles (up to 5000) + Bible names
  LOOKUP_BODY: "512kb", // 2026-11-08: one Bible chapter (longest: Psalm 119)
  CMD_BODY: "48kb", // 2026-12-09: was 16kb — "new-song" carries a whole song (10,000 chars, up to 4 bytes each in UTF-8)
  EDIT_MAX: 3000, // 2026-12-08: one slide's text from the phone (REMOTE_EDIT_MAX in src/lib/remoteLink.ts)
  // 2026-12-09 (Mira): a new song typed on the phone — same limits as MY_SONGS_LIMITS in src/lib/mySongsStore.ts
  SONG_TITLE_MAX: 120,
  SONG_FIELD_MAX: 80,
  SONG_LYRICS_MAX: 10000,
  ALERT_MAX: 200,
  HEARTBEAT_MS: 15000,
  // 2026-12-02 (Jarvis): token expiry (see the note at the top)
  TOKEN_IDLE_MS: 12 * 60 * 60 * 1000, // no open connection and no command for 12 h
  TOKEN_MAX_MS: 24 * 60 * 60 * 1000, // 24 h after login, even if still in use
  MAX_TOKENS: 50, // when full, the oldest login is dropped
  // 2026-12-08 (Mira): uploads from the phone (same limits as MEDIA_LIMITS in src/lib/mediaStore.ts)
  IMAGE_MAX: 25 * 1024 * 1024,
  VIDEO_MAX: 200 * 1024 * 1024,
  UPLOADS_MAX: 3, // waiting on this laptop at the same time (one per phone)
  UPLOAD_TTL_MS: 10 * 60 * 1000, // not saved by the laptop by then → removed, the phone is told
};
const UPLOAD_TYPES: Record<string, "image" | "video"> = {
  "image/jpeg": "image",
  "image/png": "image",
  "image/webp": "image",
  "video/mp4": "video",
  "video/webm": "video",
};

const ALLOWED_CMDS = ["next", "prev", "golive", "black", "clear", "logo", "live", "select", "alert", "stage-msg", "add-song", "remove", "move", "bible-lookup", "add-verses", "set-bg", "open-output", "edit-slide", "slide-size", "new-song"] as const;
type RemoteCmd =
  | { type: "next" | "prev" | "golive" | "black" | "clear" | "logo" }
  | { type: "live" | "select"; itemId: string; slide: number }
  | { type: "alert"; text: string; show: boolean }
  | { type: "stage-msg"; text: string; show: boolean; blink: boolean }
  | { type: "add-song"; songId: string; live: boolean }
  | { type: "remove"; itemId: string }
  | { type: "move"; itemId: string; dir: "up" | "down" }
  | { type: "bible-lookup"; reqId: string; bibleId: string; ref?: string; book?: number; chapter?: number }
  | { type: "add-verses"; bibleId: string; book: number; chapter: number; verses: number[]; live: boolean }
  | { type: "set-bg"; scope: "item" | "all"; itemId?: string; bgId: string | null }
  | { type: "open-output"; kind: "main" | "stage" }
  | { type: "edit-slide"; itemId: string; slide: number; block: string; expect: string }
  | { type: "slide-size"; itemId: string; slide: number; scale: number }
  | { type: "new-song"; title: string; author: string; key: string; lyrics: string; then: "none" | "add" | "live" };

/** 2026-11-17: background ids — built-in "bg-…" or a Media upload "img-…" / "vid-…" (same rule as SONG_BG_ID_RE in the app). */
const BG_ID_RE = /^(bg|img|vid)-[\w-]{1,70}$/;
/** 2026-11-08: ids from the app (songs "song-1" / "user-…", schedule "sched-…", Bibles "KJV"). */
const ID_RE = /^[\w.:-]{1,100}$/;
const intIn = (v: unknown, min: number, max: number) => (Number.isInteger(v) && (v as number) >= min && (v as number) <= max ? (v as number) : null);

/** Host header names a laptop page uses ("localhost:3000", "127.0.0.1:3000", "[::1]:3000"). */
const LOCAL_HOST_RE = /^(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/i;

/**
 * True only for requests from this computer. 2026-11-09: also checks the Host header, so a
 * website opened on the laptop cannot use DNS rebinding (its own domain pointed at 127.0.0.1)
 * to read the PIN or send host commands — such a request still carries that site's Host name.
 */
export function isLocal(req: Request): boolean {
  const a = req.socket.remoteAddress || "";
  if (a !== "127.0.0.1" && a !== "::1" && a !== "::ffff:127.0.0.1") return false;
  return LOCAL_HOST_RE.test(String(req.headers.host || ""));
}

function newPin(): string {
  return String(crypto.randomInt(0, 1_000_000)).padStart(6, "0");
}

function lanUrls(port: number): string[] {
  const out: string[] = [];
  for (const list of Object.values(os.networkInterfaces())) {
    for (const ni of list || []) {
      if (ni.family === "IPv4" && !ni.internal) out.push(`http://${ni.address}:${port}/?remote`);
    }
  }
  return out;
}

/** Validates a command from a phone; returns a clean copy or null. */
function cleanCmd(raw: unknown): RemoteCmd | null {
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
    return { type, text: c.text.slice(0, RL.ALERT_MAX), show: c.show === true };
  }
  // 2026-11-15 (Mira): Stage screen announcement (musicians only)
  if (type === "stage-msg") {
    if (typeof c.text !== "string") return null;
    return { type, text: c.text.slice(0, RL.ALERT_MAX), show: c.show === true, blink: c.blink === true };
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
  // 2026-12-08 (Mira): edit / split one slide from the phone — the laptop checks `expect` and saves
  if (type === "edit-slide") {
    if (typeof c.itemId !== "string" || !ID_RE.test(c.itemId)) return null;
    const slide = intIn(c.slide, 0, 10000);
    if (slide === null || typeof c.block !== "string" || typeof c.expect !== "string") return null;
    if (!c.block.trim() || c.block.length > RL.EDIT_MAX || c.expect.length > 200) return null;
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
    if (!title || title.length > RL.SONG_TITLE_MAX || !lyrics.trim() || lyrics.length > RL.SONG_LYRICS_MAX) return null;
    const field = (v: unknown) => (typeof v === "string" ? v.trim().slice(0, RL.SONG_FIELD_MAX) : "");
    const then = c.then === "add" || c.then === "live" ? c.then : "none";
    return { type, title, author: field(c.author), key: field(c.key), lyrics, then };
  }
  return { type } as RemoteCmd;
}

function openSse(res: Response) {
  res.writeHead(200, {
    "Content-Type": "text/event-stream",
    "Cache-Control": "no-cache, no-transform",
    Connection: "keep-alive",
    "X-Accel-Buffering": "no",
  });
  res.write("retry: 2000\n\n");
}
const send = (res: Response, data: unknown) => res.write(`data: ${JSON.stringify(data)}\n\n`);

export function registerRemoteRoutes(app: Express, port: number) {
  let pin = newPin();
  const tokens = new Map<string, { created: number; lastSeen: number }>(); // 2026-12-02: was a Set (never expired)
  const hosts = new Map<Response, string>(); // res → host id
  let activeHost: Response | null = null;
  const remotes = new Map<Response, string>(); // res → token
  const loginTries = new Map<string, { count: number; resetAt: number }>();
  const cmdRate = new Map<string, { count: number; at: number }>();
  let lastState = ""; // last snapshot (JSON), sent to phones when they connect
  let lastLibrary = ""; // 2026-11-08: last song list + Bibles (JSON message), sent to phones when they connect
  // 2026-12-08 (Mira): files from phones waiting for the laptop tab to save them in Media
  const uploads = new Map<string, { file: string; mime: string; name: string; size: number; token: string; at: number; ready: boolean }>();
  let uploadDir = "";
  const uploadPath = (id: string) => {
    if (!uploadDir) uploadDir = fs.mkdtempSync(path.join(os.tmpdir(), "wtp-remote-upload-"));
    return path.join(uploadDir, id);
  };
  /** Removes an upload (temp file too) and tells the phone that sent it how it ended. */
  const endUpload = (id: string, result: { mediaId?: string; error?: string } | null) => {
    const u = uploads.get(id);
    if (!u) return;
    uploads.delete(id);
    fs.rm(u.file, { force: true }, () => {});
    if (result) remotes.forEach((t, r) => t === u.token && send(r, { type: "upload-done", id, ...result }));
  };

  const log = () => {
    console.log(`📱 Phone remote PIN: ${pin}`);
    for (const u of lanUrls(port)) console.log(`   ${u}`);
  };
  log();

  const tellHosts = (data: unknown) => hosts.forEach((_id, h) => send(h, data));
  const setActive = (res: Response | null) => {
    if (activeHost !== res) {
      lastState = ""; // the new tab sends its own snapshot right away
      lastLibrary = ""; // …and its own library
    }
    activeHost = res;
    hosts.forEach((id, h) => send(h, { type: "role", hostId: id, active: h === res }));
  };
  const isActiveId = (req: Request) => {
    const id = String(req.get("X-Host-Id") || "");
    return !!activeHost && !!id && hosts.get(activeHost) === id;
  };
  const tellRemotes = (data: unknown) => remotes.forEach((_t, r) => send(r, data));
  const counts = () => {
    tellHosts({ type: "remotes", count: remotes.size });
    tellRemotes({ type: "host", connected: hosts.size > 0 });
  };

  setInterval(() => {
    hosts.forEach((_id, h) => h.write(": ping\n\n"));
    remotes.forEach((_t, r) => r.write(": ping\n\n"));
    const now = Date.now();
    // 2026-12-02 (Jarvis): a phone with an open connection is "in use"; past 24 h it is logged out
    let dropped = false;
    remotes.forEach((t, r) => {
      const v = tokens.get(t);
      if (v && now - v.created < RL.TOKEN_MAX_MS) {
        v.lastSeen = now;
        return;
      }
      tokens.delete(t);
      send(r, { type: "logout", reason: "expired" });
      r.end();
      remotes.delete(r);
      dropped = true;
    });
    for (const [t, v] of tokens) if (expired(v, now)) tokens.delete(t);
    if (dropped) counts();
    for (const [k, v] of loginTries) if (now >= v.resetAt) loginTries.delete(k);
    for (const k of cmdRate.keys()) if (!tokens.has(k)) cmdRate.delete(k);
    for (const [id, u] of uploads) if (u.ready && now - u.at > RL.UPLOAD_TTL_MS) endUpload(id, { error: "Hindi na-save ng laptop ang upload. Subukan ulit." });
  }, RL.HEARTBEAT_MS).unref();

  const localOnly = (req: Request, res: Response, next: () => void) => {
    if (!isLocal(req)) return res.status(403).json({ error: "Sa laptop lang ito (localhost)." });
    next();
  };
  const tokenOf = (req: Request) => String(req.get("X-Remote-Token") || req.query.token || "");
  const expired = (v: { created: number; lastSeen: number }, now: number) =>
    now - v.created >= RL.TOKEN_MAX_MS || now - v.lastSeen >= RL.TOKEN_IDLE_MS;
  /** 2026-12-02 (Jarvis): true when the token exists and has not expired (then it counts as "seen now"); an expired one is removed. */
  const tokenOk = (t: string): boolean => {
    const v = t ? tokens.get(t) : undefined;
    if (!v) return false;
    const now = Date.now();
    if (expired(v, now)) {
      tokens.delete(t);
      return false;
    }
    v.lastSeen = now;
    return true;
  };

  // ----- host (laptop) -----
  app.get("/api/remote/info", localOnly, (_req, res) => {
    res.set("Cache-Control", "no-store");
    res.json({ pin, urls: lanUrls(port), remotes: remotes.size });
  });

  app.post("/api/remote/new-pin", localOnly, (_req, res) => {
    pin = newPin();
    tokens.clear();
    remotes.forEach((_t, r) => {
      send(r, { type: "logout" });
      r.end();
    });
    remotes.clear();
    log();
    counts();
    res.json({ pin });
  });

  app.get("/api/remote/host-events", localOnly, (req, res) => {
    if (hosts.size >= RL.MAX_HOSTS) return res.status(429).end();
    openSse(res);
    hosts.set(res, crypto.randomBytes(12).toString("hex"));
    setActive(res); // the newest tab takes over
    send(res, { type: "remotes", count: remotes.size });
    counts();
    req.on("close", () => {
      hosts.delete(res);
      if (activeHost === res) setActive([...hosts.keys()].pop() ?? null); // next newest tab
      counts();
    });
  });

  app.post("/api/remote/take-over", localOnly, (req, res) => {
    const id = String(req.get("X-Host-Id") || "");
    const h = [...hosts].find(([, hid]) => hid === id)?.[0];
    if (!h) return res.status(404).end();
    setActive(h);
    res.status(204).end();
  });

  app.post("/api/remote/host-state", localOnly, express.json({ limit: RL.STATE_BODY }), (req, res) => {
    if (!isActiveId(req)) return res.status(409).end(); // another tab is in charge
    if (!req.body || typeof req.body !== "object") return res.status(400).end();
    lastState = JSON.stringify({ type: "state", state: req.body });
    remotes.forEach((_t, r) => r.write(`data: ${lastState}\n\n`));
    res.status(204).end();
  });

  // 2026-11-08: song titles + Bibles for the phones' Library tab
  app.post("/api/remote/host-library", localOnly, express.json({ limit: RL.LIBRARY_BODY }), (req, res) => {
    if (!isActiveId(req)) return res.status(409).end();
    if (!req.body || typeof req.body !== "object" || !Array.isArray(req.body.songs)) return res.status(400).end();
    lastLibrary = JSON.stringify({ type: "library", library: req.body });
    remotes.forEach((_t, r) => r.write(`data: ${lastLibrary}\n\n`));
    res.status(204).end();
  });

  // 2026-11-08: answer to a Bible lookup (not kept — only the phones connected now need it)
  app.post("/api/remote/host-lookup", localOnly, express.json({ limit: RL.LOOKUP_BODY }), (req, res) => {
    if (!isActiveId(req)) return res.status(409).end();
    if (!req.body || typeof req.body !== "object" || typeof req.body.reqId !== "string") return res.status(400).end();
    tellRemotes({ type: "lookup", result: req.body });
    res.status(204).end();
  });

  // ----- remote (phone) -----
  app.post("/api/remote/login", express.json({ limit: "1kb" }), (req, res) => {
    const ip = req.socket.remoteAddress || "?";
    const now = Date.now();
    let t = loginTries.get(ip);
    if (!t || now >= t.resetAt) {
      t = { count: 0, resetAt: now + RL.LOGIN_WINDOW_MS };
      loginTries.set(ip, t);
    }
    if (t.count >= RL.LOGIN_MAX) {
      res.set("Retry-After", String(Math.ceil((t.resetAt - now) / 1000)));
      return res.status(429).json({ error: "Sobrang daming mali. Subukan ulit pagkalipas ng ilang minuto." });
    }
    const given = String(req.body?.pin ?? "").trim();
    const ok = given.length === pin.length && crypto.timingSafeEqual(Buffer.from(given), Buffer.from(pin));
    if (!ok) {
      t.count += 1;
      return res.status(401).json({ error: "Maling PIN." });
    }
    loginTries.delete(ip);
    const token = crypto.randomBytes(24).toString("hex");
    // 2026-12-02: cap — drop the oldest login (Map keeps insertion order) and close its phone
    while (tokens.size >= RL.MAX_TOKENS) {
      const oldest = tokens.keys().next().value as string;
      tokens.delete(oldest);
      remotes.forEach((t, r) => {
        if (t !== oldest) return;
        send(r, { type: "logout", reason: "expired" });
        r.end();
        remotes.delete(r);
      });
    }
    tokens.set(token, { created: now, lastSeen: now });
    res.json({ token });
  });

  app.get("/api/remote/check", (req, res) => {
    res.set("Cache-Control", "no-store");
    res.status(tokenOk(tokenOf(req)) ? 200 : 401).json({ host: hosts.size > 0 });
  });

  app.get("/api/remote/events", (req, res) => {
    const token = tokenOf(req);
    if (!tokenOk(token)) return res.status(401).end();
    if (remotes.size >= RL.MAX_REMOTES) return res.status(429).end();
    openSse(res);
    remotes.set(res, token);
    send(res, { type: "host", connected: hosts.size > 0 });
    if (lastState) res.write(`data: ${lastState}\n\n`);
    if (lastLibrary) res.write(`data: ${lastLibrary}\n\n`);
    counts();
    req.on("close", () => {
      remotes.delete(res);
      counts();
    });
  });

  app.post("/api/remote/cmd", express.json({ limit: RL.CMD_BODY }), (req, res) => {
    const token = tokenOf(req);
    if (!tokenOk(token)) return res.status(401).json({ error: "Mag-login ulit (PIN)." });
    const now = Date.now();
    const r = cmdRate.get(token);
    if (r && now - r.at < 1000) {
      if (++r.count > RL.CMD_PER_SEC) return res.status(429).end();
    } else cmdRate.set(token, { count: 1, at: now });
    const cmd = cleanCmd(req.body?.cmd);
    if (!cmd) return res.status(400).json({ error: "Hindi kilalang command." });
    if (!activeHost) return res.status(409).json({ error: "Buksan ang Simulator sa laptop." });
    send(activeHost, { type: "cmd", cmd }); // only the tab in charge runs phone commands
    res.status(204).end();
  });

  // ----- 2026-12-08 (Mira): background upload from a phone -----
  app.post("/api/remote/upload", (req, res) => {
    const token = tokenOf(req);
    if (!tokenOk(token)) return res.status(401).json({ error: "Mag-login ulit (PIN)." });
    if (!activeHost) return res.status(409).json({ error: "Buksan ang Simulator sa laptop." });
    const mime = String(req.get("Content-Type") || "").split(";")[0].trim().toLowerCase();
    const kind = UPLOAD_TYPES[mime];
    if (!kind) return res.status(415).json({ error: "JPG, PNG, WebP, MP4 o WebM lang ang puwede." });
    const max = kind === "video" ? RL.VIDEO_MAX : RL.IMAGE_MAX;
    const size = Number(req.get("Content-Length"));
    if (!Number.isInteger(size) || size <= 0) return res.status(411).json({ error: "Walang laman ang file." });
    if (size > max) return res.status(413).json({ error: kind === "video" ? "Sobrang laki (max 200 MB bawat video)." : "Sobrang laki (max 25 MB)." });
    if ([...uploads.values()].some((u) => u.token === token)) return res.status(429).json({ error: "May ina-upload pa. Hintayin muna matapos." });
    if (uploads.size >= RL.UPLOADS_MAX) return res.status(429).json({ error: "Maraming upload ngayon. Subukan ulit mamaya." });
    let name = "";
    try {
      name = decodeURIComponent(String(req.get("X-File-Name") || ""));
    } catch {
      /* bad encoding → default name */
    }
    name = name.replace(/[\u0000-\u001f<>]/g, "").trim().slice(0, 80) || (kind === "video" ? "Video" : "Larawan");

    const id = crypto.randomBytes(12).toString("hex");
    const file = uploadPath(id);
    uploads.set(id, { file, mime, name, size, token, at: Date.now(), ready: false });
    const out = fs.createWriteStream(file, { flags: "wx" });
    let got = 0;
    let over = false;
    const fail = (status: number, error: string) => {
      if (over) return;
      over = true;
      req.unpipe(out);
      out.destroy();
      endUpload(id, null);
      if (!res.headersSent) res.status(status).set("Connection", "close").json({ error });
    };
    req.on("data", (c: Buffer) => {
      got += c.length;
      if (got > size) fail(413, "Mas malaki ang file kaysa sinabi.");
    });
    req.on("aborted", () => fail(400, "Naputol ang upload."));
    out.on("error", () => fail(500, "Hindi ma-save sa laptop."));
    out.on("finish", () => {
      if (over) return;
      if (got !== size) return fail(400, "Naputol ang upload.");
      const u = uploads.get(id);
      if (!u) return fail(500, "Hindi ma-save sa laptop.");
      if (!activeHost) return fail(409, "Buksan ang Simulator sa laptop.");
      over = true;
      u.ready = true;
      u.at = Date.now();
      send(activeHost, { type: "upload", upload: { id, name, mime, size } });
      res.status(202).json({ id });
    });
    req.pipe(out);
  });

  app.get("/api/remote/upload/:id", localOnly, (req, res) => {
    const u = uploads.get(req.params.id);
    if (!u || !u.ready) return res.status(404).end();
    res.set({ "Content-Type": u.mime, "Content-Length": String(u.size), "Cache-Control": "no-store" });
    fs.createReadStream(u.file)
      .on("error", () => res.destroy())
      .pipe(res);
  });

  app.post("/api/remote/upload/:id/done", localOnly, express.json({ limit: "2kb" }), (req, res) => {
    if (!uploads.get(req.params.id)?.ready) return res.status(404).end();
    const mediaId = typeof req.body?.mediaId === "string" && BG_ID_RE.test(req.body.mediaId) ? req.body.mediaId : undefined;
    const error = typeof req.body?.error === "string" ? req.body.error.slice(0, 200) : undefined;
    endUpload(req.params.id, mediaId ? { mediaId } : { error: error || "Hindi na-save sa laptop." });
    res.status(204).end();
  });
}
