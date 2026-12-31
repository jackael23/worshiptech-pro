/**
 * 2026-12-05 (Jarvis): ONLINE phone remote — for the live site (web.app), where there is no
 * local server and a phone cannot reach the laptop's LAN address. Firebase Realtime Database is
 * the relay instead of remoteServer.ts. The same WiFi way (npm start) is not touched.
 *
 *   remote/{code}/                    one session (code = 8 characters, see remoteCloudCore.ts)
 *     owner, createdAt, expiresAt     the laptop's Firebase uid; 24 h
 *     hosts/{tabId}: true             Simulator tabs open now (removed by onDisconnect)
 *     activeTab                       the tab the phones follow (newest tab takes over, like LAN)
 *     state | library | lookup        JSON text from the laptop (same content as on the LAN)
 *     pics/{hash}                     big pictures, sent once (state says "wtp-pic:{hash}")
 *     phones/{uid}: {online, joinedAt}   phones that typed the code (anonymous Firebase login)
 *     cmds/{pushId}: {by, cmd, at}    phone → laptop; the laptop checks it with cleanCmd, runs it, deletes it
 *
 * Who may read / write what: database.rules.json. Firebase is loaded only when the online remote
 * is used (dynamic imports), so the app does not get heavier for anyone else.
 */
import type { Database, DataSnapshot, Unsubscribe } from "firebase/database";
import { activeFirebaseConfig, EMULATOR, isFirebaseAvailable, loadFirebase } from "./firebase";
import { remoteDatabaseURL } from "./firebaseConfig";
import { cleanCmd, CMD_MAX_BYTES } from "./remoteCmd";
import type { RemoteCmd } from "./remoteCmd";
import { CMD_STALE_MS, CmdLimiter, countOnline, isValidCode, newCode, packPics, picRefs, RENEW_BEFORE_MS, SESSION_MS, unpackPics } from "./remoteCloudCore";

type DbMod = typeof import("firebase/database");

const EMULATOR_DB_URL = "http://127.0.0.1:9000/?ns=demo-wtp-default-rtdb";
const dbUrl = () => (EMULATOR ? EMULATOR_DB_URL : remoteDatabaseURL);

/** true = this build can use the online remote (Firebase config + Realtime Database URL are set). */
export const cloudRemoteAvailable = (): boolean => isFirebaseAvailable() && !!dbUrl();

function openDb(dbm: DbMod, app: import("firebase/app").FirebaseApp): Database {
  const db = dbm.getDatabase(app, dbUrl());
  if (EMULATOR) {
    try {
      dbm.connectDatabaseEmulator(db, "127.0.0.1", 9000);
    } catch {
      /* already connected */
    }
  }
  return db;
}

const isDenied = (e: unknown) => /permission|denied/i.test(String((e as { code?: string; message?: string })?.code || (e as Error)?.message || e));

// ================================================================ laptop ("host")

export interface CloudHostEvents {
  onCmd: (cmd: RemoteCmd) => void;
  onPhones: (count: number) => void;
  /** true = phones follow this tab. */
  onActive: (active: boolean) => void;
  /** The session is over: "expired" (time for a new code) or "gone" (deleted, e.g. another tab made a new code). */
  onEnded: (reason: "expired" | "gone") => void;
}

export interface CloudHost {
  code: string;
  expiresAt: number;
  publishState: (json: string) => void;
  publishLibrary: (json: string) => void;
  publishLookup: (json: string) => void;
  takeOver: () => void;
  /** removeSession = delete the whole session (phones are logged out). */
  stop: (removeSession: boolean) => Promise<void>;
}

export class CloudRemoteError extends Error {
  constructor(
    public kind: "login" | "offline" | "denied" | "config",
    message: string,
  ) {
    super(message);
  }
}

/**
 * Starts (or resumes, when `code` is still ours and not near its end) an online session for this
 * laptop tab. Needs a Firebase login (the same account whose plan unlocked the remote).
 */
export async function startCloudHost(opts: { code?: string | null; tabId: string; events: CloudHostEvents }): Promise<CloudHost> {
  if (!cloudRemoteAvailable()) throw new CloudRemoteError("config", "This build has no Realtime Database URL.");
  const fb = await loadFirebase().catch(() => {
    throw new CloudRemoteError("offline", "Could not load Firebase. Is there internet?");
  });
  await fb.auth.authStateReady();
  const user = fb.auth.currentUser;
  if (!user) throw new CloudRemoteError("login", "Log in to your account first (Google or email) to use the online remote.");
  const uid = user.uid;
  const dbm: DbMod = await import("firebase/database");
  const db = openDb(dbm, fb.app);
  const { ref, get, set, update, remove, onValue, onChildAdded, onDisconnect, runTransaction, serverTimestamp } = dbm;

  // ---- resume our code, or make a new one
  let code = "";
  let expiresAt = 0;
  if (opts.code && isValidCode(opts.code)) {
    try {
      const owner = await get(ref(db, `remote/${opts.code}/owner`));
      if (owner.val() === uid) {
        const exp = Number((await get(ref(db, `remote/${opts.code}/expiresAt`))).val()) || 0;
        if (exp - Date.now() > RENEW_BEFORE_MS) {
          code = opts.code;
          expiresAt = exp;
        } else await remove(ref(db, `remote/${opts.code}`)).catch(() => {});
      }
    } catch {
      /* not ours / gone — make a new one */
    }
  }
  for (let tries = 0; !code && tries < 5; tries++) {
    const c = newCode();
    const exp = Date.now() + SESSION_MS;
    try {
      // the rules allow this only when remote/{c} does not exist yet, so a taken code fails here
      await set(ref(db, `remote/${c}`), { owner: uid, createdAt: serverTimestamp(), expiresAt: exp });
      code = c;
      expiresAt = exp;
    } catch (e) {
      if (!isDenied(e)) throw new CloudRemoteError("offline", "Could not connect to Firebase. Is there internet?");
    }
  }
  if (!code) throw new CloudRemoteError("denied", "Could not create an online session. Check the database rules (are they deployed?).");

  const base = `remote/${code}`;
  const unsubs: Unsubscribe[] = [];
  let stopped = false;
  let active = false;
  let hosts: Record<string, unknown> = {};
  let serverOffset = 0;
  const limiter = new CmdLimiter();
  const sentPics = new Set<string>();
  const hostRef = ref(db, `${base}/hosts/${opts.tabId}`);
  const activeRef = ref(db, `${base}/activeTab`);
  const ended = (reason: "expired" | "gone") => {
    if (stopped) return;
    opts.events.onEnded(reason);
  };

  // ---- this tab is open (again after every reconnect)
  unsubs.push(
    onValue(ref(db, ".info/connected"), (s) => {
      if (stopped || s.val() !== true) return;
      onDisconnect(hostRef)
        .remove()
        .then(() => set(hostRef, true))
        .catch(() => {});
    }),
  );
  unsubs.push(onValue(ref(db, ".info/serverTimeOffset"), (s) => (serverOffset = Number(s.val()) || 0)));

  // ---- which tab is in charge
  const takeOver = () => {
    set(activeRef, opts.tabId).catch(() => {});
  };
  unsubs.push(
    onValue(
      activeRef,
      (s) => {
        const now = s.val() === opts.tabId;
        if (now !== active) {
          active = now;
          opts.events.onActive(now);
        }
      },
      () => ended("gone"),
    ),
  );
  unsubs.push(
    onValue(
      ref(db, `${base}/hosts`),
      (s) => {
        hosts = (s.val() as Record<string, unknown>) || {};
        if (!hosts[opts.tabId]) return;
        // the tab in charge was closed → the first open tab to notice takes over
        runTransaction(activeRef, (cur: string | null) => (cur && hosts[cur] ? undefined : opts.tabId)).catch(() => {});
      },
      () => ended("gone"),
    ),
  );
  takeOver(); // the newest tab takes over (same as the local server)

  // ---- the session itself (deleted = another tab made a new code, or "I-off")
  unsubs.push(
    onValue(
      ref(db, `${base}/owner`),
      (s) => {
        if (s.val() !== uid) ended("gone");
      },
      () => ended("gone"),
    ),
  );
  const renewIn = Math.max(5_000, expiresAt - RENEW_BEFORE_MS - Date.now());
  const renewTimer = setTimeout(() => ended("expired"), Math.min(renewIn, 2_147_000_000));

  // ---- phones
  unsubs.push(onValue(ref(db, `${base}/phones`), (s) => opts.events.onPhones(countOnline(s.val())), () => {}));

  // ---- commands from phones (only the tab in charge runs and deletes them)
  unsubs.push(
    onChildAdded(ref(db, `${base}/cmds`), (s: DataSnapshot) => {
      if (stopped || !active) return;
      const v = s.val() as { by?: unknown; cmd?: unknown; at?: unknown } | null;
      remove(s.ref).catch(() => {});
      if (!v || typeof v.cmd !== "string" || v.cmd.length > CMD_MAX_BYTES) return;
      if (typeof v.at === "number" && Date.now() + serverOffset - v.at > CMD_STALE_MS) return; // too old
      if (!limiter.allow(String(v.by || "?"))) return;
      let raw: unknown;
      try {
        raw = JSON.parse(v.cmd);
      } catch {
        return;
      }
      const cmd = cleanCmd(raw);
      if (cmd) opts.events.onCmd(cmd);
    }),
  );

  const write = (path: string, value: string) => {
    if (stopped || !active) return;
    set(ref(db, `${base}/${path}`), value).catch(() => {});
  };

  return {
    code,
    expiresAt,
    publishState: (json) => {
      if (stopped || !active) return;
      const packed = packPics(json);
      const fresh: Record<string, string> = {};
      for (const [h, d] of Object.entries(packed.pics)) if (!sentPics.has(h)) fresh[`pics/${h}`] = d;
      const keys = Object.keys(fresh);
      // pictures first, then the snapshot that points to them
      const pics = keys.length ? update(ref(db, base), fresh) : Promise.resolve();
      pics
        .then(() => {
          keys.forEach((k) => sentPics.add(k.slice(5)));
          write("state", packed.json);
        })
        .catch(() => {});
    },
    publishLibrary: (json) => write("library", json),
    publishLookup: (json) => write("lookup", json),
    takeOver,
    stop: async (removeSession) => {
      if (stopped) return;
      stopped = true;
      clearTimeout(renewTimer);
      unsubs.forEach((u) => u());
      await onDisconnect(hostRef)
        .cancel()
        .catch(() => {});
      if (removeSession) await remove(ref(db, base)).catch(() => {});
      else await remove(hostRef).catch(() => {});
    },
  };
}

// ================================================================ phone

export interface CloudPhoneHandlers {
  onState: (json: string) => void;
  onLibrary: (json: string) => void;
  onLookup: (json: string) => void;
  /** a Simulator tab is open on the laptop */
  onHost: (connected: boolean) => void;
  onConn: (online: boolean) => void;
  /** the session ended (new code, I-off, expired) or this phone was removed */
  onLogout: () => void;
}

export interface CloudPhone {
  /** "ok" | "rate" (too many) | "logout" (session gone) | "error" (offline) */
  send: (cmd: RemoteCmd) => Promise<"ok" | "rate" | "logout" | "error">;
  close: (leave: boolean) => void;
}

let phoneDb: Promise<{ db: Database; uid: string; dbm: DbMod }> | null = null;

/** The phone's own Firebase app ("wtp-remote") with an anonymous login, so a Google login in the same browser is never replaced. */
function phoneDatabase() {
  phoneDb ??= (async () => {
    const [appMod, authMod, dbm] = await Promise.all([import("firebase/app"), import("firebase/auth"), import("firebase/database")]);
    const app = appMod.getApps().find((a) => a.name === "wtp-remote") || appMod.initializeApp(activeFirebaseConfig, "wtp-remote");
    const auth = authMod.getAuth(app);
    if (EMULATOR) {
      try {
        authMod.connectAuthEmulator(auth, "http://127.0.0.1:9099", { disableWarnings: true });
      } catch {
        /* already */
      }
    }
    await auth.authStateReady();
    const user = auth.currentUser || (await authMod.signInAnonymously(auth)).user;
    return { db: openDb(dbm, app), uid: user.uid, dbm };
  })();
  phoneDb.catch(() => {
    phoneDb = null;
  });
  return phoneDb;
}

/** Tries the code: null = joined, otherwise the message to show. */
export async function joinCloudCode(code: string): Promise<string | null> {
  if (!isValidCode(code)) return "The code has 8 characters (e.g. K7QM-2XPA).";
  let p;
  try {
    p = await phoneDatabase();
  } catch (e) {
    return /admin-restricted|operation-not-allowed/i.test(String((e as { code?: string })?.code || e))
      ? "The online remote is not turned on in Firebase yet (Anonymous login)."
      : "Could not connect. Does the phone have internet?";
  }
  const { db, uid, dbm } = p;
  try {
    await dbm.set(dbm.ref(db, `remote/${code}/phones/${uid}`), { online: true, joinedAt: dbm.serverTimestamp() });
    return null;
  } catch (e) {
    return isDenied(e) ? "Wrong code, or the session has ended. Check the code on the laptop again." : "Could not connect. Does the phone have internet?";
  }
}

/** Listens to a session the phone already joined (joinCloudCode). */
export async function connectCloudPhone(code: string, h: CloudPhoneHandlers): Promise<CloudPhone> {
  const { db, uid, dbm } = await phoneDatabase();
  const { ref, get, set, push, remove, onValue, onDisconnect, serverTimestamp } = dbm;
  const base = `remote/${code}`;
  const meOnline = ref(db, `${base}/phones/${uid}/online`);
  const unsubs: Unsubscribe[] = [];
  let closed = false;
  let loggedOut = false;
  const logout = () => {
    if (closed || loggedOut) return;
    loggedOut = true;
    h.onLogout();
  };
  const pics = new Map<string, string>();
  let stateSeq = 0;

  unsubs.push(
    onValue(ref(db, ".info/connected"), (s) => {
      const on = s.val() === true;
      h.onConn(on);
      if (!on || closed) return;
      // back online: mark this phone online again (it may have been removed meanwhile → logout)
      onDisconnect(meOnline)
        .remove()
        .then(() => set(meOnline, true))
        .catch((e) => {
          if (isDenied(e)) logout();
        });
    }),
  );
  unsubs.push(
    onValue(
      ref(db, `${base}/hosts`),
      (s) => h.onHost(!!s.val() && Object.keys(s.val() as object).length > 0),
      () => logout(), // no longer allowed = session deleted / new code
    ),
  );
  unsubs.push(
    onValue(
      ref(db, `${base}/state`),
      async (s) => {
        const packed = s.val();
        if (typeof packed !== "string") return;
        const my = ++stateSeq;
        const need = picRefs(packed).filter((x) => !pics.has(x));
        await Promise.all(
          need.map((x) =>
            get(ref(db, `${base}/pics/${x}`))
              .then((p) => {
                if (typeof p.val() === "string") pics.set(x, p.val());
              })
              .catch(() => {}),
          ),
        );
        if (pics.size > 80) for (const k of [...pics.keys()].slice(0, pics.size - 80)) pics.delete(k);
        if (my === stateSeq && !closed) h.onState(unpackPics(packed, pics));
      },
      () => logout(),
    ),
  );
  unsubs.push(
    onValue(
      ref(db, `${base}/library`),
      (s) => {
        if (typeof s.val() === "string") h.onLibrary(s.val());
      },
      () => {},
    ),
  );
  let firstLookup = true;
  unsubs.push(
    onValue(
      ref(db, `${base}/lookup`),
      (s) => {
        // the first value is an old answer (for another phone or an earlier search) — skip it
        if (firstLookup) {
          firstLookup = false;
          return;
        }
        if (typeof s.val() === "string") h.onLookup(s.val());
      },
      () => {},
    ),
  );

  const limiter = new CmdLimiter();
  return {
    send: async (cmd) => {
      if (closed || loggedOut) return "logout";
      if (!limiter.allow("me")) return "rate";
      const text = JSON.stringify(cmd);
      if (text.length > CMD_MAX_BYTES) return "error";
      try {
        await push(ref(db, `${base}/cmds`), { by: uid, cmd: text, at: serverTimestamp() });
        return "ok";
      } catch (e) {
        if (isDenied(e)) {
          logout();
          return "logout";
        }
        return "error";
      }
    },
    close: (leave) => {
      if (closed) return;
      closed = true;
      unsubs.forEach((u) => u());
      onDisconnect(meOnline)
        .cancel()
        .catch(() => {});
      if (leave) remove(ref(db, `${base}/phones/${uid}`)).catch(() => {});
      else remove(meOnline).catch(() => {});
    },
  };
}
