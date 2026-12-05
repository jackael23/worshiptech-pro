/**
 * 2026-12-05 (Jarvis): online phone remote (live site) — the pure parts, kept apart from the
 * Firebase code (remoteCloud.ts) so they can be unit-tested without a network:
 *  - room code: 8 characters from 32 easy-to-read ones (no 0/O, 1/I), ~40 bits, so nobody can
 *    guess a church's code; shown as "K7QM-2XPA".
 *  - pictures: a snapshot can carry the same big picture again and again (the background of every
 *    slide). Online, every byte is downloaded by every phone, so each big data: picture travels
 *    ONCE as remote/{code}/pics/{hash} and the snapshot only says "wtp-pic:{hash}".
 *  - a small rate limit for phone commands (the database rules cannot count per second).
 */

export const CODE_ALPHABET = "23456789ABCDEFGHJKLMNPQRSTUVWXYZ";
export const CODE_LENGTH = 8;
const CODE_RE = new RegExp(`^[${CODE_ALPHABET}]{${CODE_LENGTH}}$`);

/** How long one online session lives (same as a phone login on the local server: 24 h). */
export const SESSION_MS = 24 * 60 * 60 * 1000;
/** A new code is made this long before the old one ends, so it never runs out during a service. */
export const RENEW_BEFORE_MS = 2 * 60 * 60 * 1000;
/** Phone commands older than this (e.g. sent while no laptop tab was open) are dropped, not run late. */
export const CMD_STALE_MS = 15_000;
/** Pictures shorter than this stay inside the snapshot. */
export const PIC_MIN_CHARS = 2_000;

/** New random room code (crypto random, no bias: 256 is a multiple of 32). */
export function newCode(random: (n: number) => Uint8Array = (n) => crypto.getRandomValues(new Uint8Array(n))): string {
  const bytes = random(CODE_LENGTH);
  let out = "";
  for (let i = 0; i < CODE_LENGTH; i++) out += CODE_ALPHABET[bytes[i] % CODE_ALPHABET.length];
  return out;
}

/** What the person typed → the code (upper case; spaces, dashes and letters never used in a code dropped). */
export function normCode(input: string): string {
  let out = "";
  for (const ch of input.toUpperCase()) if (CODE_ALPHABET.includes(ch)) out += ch;
  return out.slice(0, CODE_LENGTH);
}

export const isValidCode = (code: string): boolean => CODE_RE.test(code);

/** "K7QM2XPA" → "K7QM-2XPA" */
export const formatCode = (code: string): string => (code.length > 4 ? `${code.slice(0, 4)}-${code.slice(4)}` : code);

/** Link a phone opens; the code is in it, so nothing needs to be typed. */
export const remoteLinkFor = (origin: string, code: string): string => `${origin.replace(/\/+$/, "")}/?remote=${code}`;

// ---------------------------------------------------------------- pictures

const DATA_URL_RE = /data:image\/[a-zA-Z+.-]+;base64,[A-Za-z0-9+/=]+/g;
const PIC_REF_RE = /wtp-pic:([a-z0-9]{6,40})/g;

/** Small, fast string hash (cyrb53) + the length — enough to tell pictures apart in one session. */
export function picHash(s: string): string {
  let h1 = 0xdeadbeef ^ s.length;
  let h2 = 0x41c6ce57 ^ s.length;
  for (let i = 0; i < s.length; i++) {
    const ch = s.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 2654435761);
    h2 = Math.imul(h2 ^ ch, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return (4294967296 * (2097151 & h2) + (h1 >>> 0)).toString(36) + s.length.toString(36);
}

/** Big data: pictures in `json` → "wtp-pic:{hash}". Returns the new text and every picture found. */
export function packPics(json: string): { json: string; pics: Record<string, string> } {
  const pics: Record<string, string> = {};
  const out = json.replace(DATA_URL_RE, (d) => {
    if (d.length < PIC_MIN_CHARS) return d;
    const h = picHash(d);
    pics[h] = d;
    return `wtp-pic:${h}`;
  });
  return { json: out, pics };
}

/** Hashes a packed text needs. */
export function picRefs(json: string): string[] {
  const out = new Set<string>();
  for (const m of json.matchAll(PIC_REF_RE)) out.add(m[1]);
  return [...out];
}

/** "wtp-pic:{hash}" → the picture from `cache` ("" when it is missing, so nothing breaks). */
export function unpackPics(json: string, cache: ReadonlyMap<string, string>): string {
  return json.replace(PIC_REF_RE, (_m, h: string) => cache.get(h) || "");
}

// ---------------------------------------------------------------- command rate limit

/** At most `max` commands per `windowMs` for each phone (same numbers as the local server). */
export class CmdLimiter {
  private seen = new Map<string, { count: number; at: number }>();
  constructor(
    private max = 20,
    private windowMs = 1000,
  ) {}
  allow(who: string, now = Date.now()): boolean {
    const r = this.seen.get(who);
    if (r && now - r.at < this.windowMs) return ++r.count <= this.max;
    this.seen.set(who, { count: 1, at: now });
    if (this.seen.size > 200) for (const [k, v] of this.seen) if (now - v.at >= this.windowMs) this.seen.delete(k);
    return true;
  }
}

/** Phones that are online right now, from remote/{code}/phones. */
export function countOnline(phones: unknown): number {
  if (!phones || typeof phones !== "object") return 0;
  return Object.values(phones as Record<string, { online?: unknown }>).filter((p) => p && p.online === true).length;
}
