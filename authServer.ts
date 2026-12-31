/**
 * 2026-11-16: accounts — server side of the login (see src/lib/auth.ts).
 *
 *    GET  /api/auth/config   { couchUrl, signup } — which CouchDB holds the accounts, and
 *                            whether this server can create them
 *    POST /api/auth/signup   { church, email, password } → creates the CouchDB user
 *
 * Login / logout do NOT pass through here: the browser talks to CouchDB's /_session itself.
 * Sign-up needs a server because CouchDB 3 lets only an admin write to _users, and the admin
 * password must never reach the browser. It is read from .env:
 *    COUCHDB_URL (default http://localhost:5984), COUCHDB_ADMIN_USER, COUCHDB_ADMIN_PASSWORD
 * A church laptop (CLOUD_URL set) passes these routes on to the hosted server (couchProxy.ts).
 *
 * New accounts get NO roles (= Free plan). The plan is a role ("plan:basic" / "plan:pro",
 * src/lib/entitlements.ts) that only an admin can set — later, the payment webhook.
 *
 * On the church laptop the server is open to the whole WiFi, so sign-up is accepted only from
 * the laptop itself. Behind a proxy (TRUST_PROXY=1 / Cloud Run) it is public, with a rate limit.
 */
import type { Express } from "express";
import { isLocal } from "./remoteServer";
import { couchEnv } from "./serverCouch";

const RL = {
  SIGNUP_WINDOW_MS: 60 * 60 * 1000,
  SIGNUP_MAX: 10, // sign-up tries per IP per hour
};
const PASSWORD_MIN = 8; // same as src/lib/auth.ts
const PASSWORD_MAX = 128;
const EMAIL_MAX = 80;
const CHURCH_MAX = 80;
const EMAIL_RE = /^[a-z0-9._%+-]+@[a-z0-9-]+(\.[a-z0-9-]+)+$/;

const tries = new Map<string, { count: number; resetAt: number }>();
function tooMany(ip: string): boolean {
  const now = Date.now();
  let b = tries.get(ip);
  if (!b || now >= b.resetAt) {
    b = { count: 0, resetAt: now + RL.SIGNUP_WINDOW_MS };
    tries.set(ip, b);
  }
  b.count += 1;
  return b.count > RL.SIGNUP_MAX;
}
setInterval(() => {
  const now = Date.now();
  for (const [ip, b] of tries) if (now >= b.resetAt) tries.delete(ip);
}, RL.SIGNUP_WINDOW_MS).unref();

/** Call after express.json() is registered. */
export function registerAuthRoutes(app: Express) {
  const { couch, hasAdmin: canSignup, userPath } = couchEnv();
  const publicSignup = process.env.TRUST_PROXY === "1" || !!process.env.K_SERVICE;

  app.get("/api/auth/config", (_req, res) => {
    // "/couch" = CouchDB behind this same address (couchProxy.ts), so the login cookie just works.
    res.json({ couchUrl: "/couch", signup: canSignup });
  });

  app.post("/api/auth/signup", async (req, res) => {
    if (!publicSignup && !isLocal(req)) return res.status(403).json({ error: "Accounts can only be created from a laptop running the app." });
    if (!canSignup) return res.status(503).json({ error: "Creating accounts is not set up on this server yet." });
    if (tooMany(req.ip || "unknown")) return res.status(429).json({ error: "Too many tries. Please try again later." });

    const body = (req.body ?? {}) as Record<string, unknown>;
    const email = typeof body.email === "string" ? body.email.trim().toLowerCase() : "";
    const church = typeof body.church === "string" ? body.church.trim().replace(/\s+/g, " ") : "";
    const password = typeof body.password === "string" ? body.password : "";
    if (email.length > EMAIL_MAX || !EMAIL_RE.test(email)) return res.status(400).json({ error: "The email is not valid." });
    if (church.length < 2 || church.length > CHURCH_MAX) return res.status(400).json({ error: `Enter the church name (2–${CHURCH_MAX} characters).` });
    if (password.length < PASSWORD_MIN || password.length > PASSWORD_MAX) {
      return res.status(400).json({ error: `The password must have ${PASSWORD_MIN}–${PASSWORD_MAX} characters.` });
    }

    try {
      const r = await couch(userPath(email), {
        method: "PUT",
        // CouchDB hashes `password` itself and never stores it as typed.
        body: JSON.stringify({ name: email, type: "user", roles: [], password, church, createdAt: new Date().toISOString() }),
      });
      if (r.status === 201 || r.status === 202) return res.status(201).json({ ok: true });
      if (r.status === 409) return res.status(409).json({ error: "This email already has an account. Just log in." });
      // The reason stays in the server log (it can name the admin user); never log the body we sent.
      console.error(`[auth] signup: CouchDB answered HTTP ${r.status}${r.status === 401 ? " — check COUCHDB_ADMIN_USER / COUCHDB_ADMIN_PASSWORD" : ""}`);
      return res.status(502).json({ error: "The account was not created. Please try again later." });
    } catch (err) {
      console.error("[auth] signup: CouchDB not reachable:", (err as Error)?.message);
      return res.status(502).json({ error: "Could not reach the account server. Please try again later." });
    }
  });
}
