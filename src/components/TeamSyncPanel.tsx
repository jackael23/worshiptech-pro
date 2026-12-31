/**
 * 2026-11-17 (Jarvis): Team sync panel (Songs tab) — one shared song library for the worship
 * team, through a Google login and Firebase (lib/teamSync.ts). Songs only.
 * Hidden until src/lib/firebaseConfig.ts is filled in.
 * Nothing from Firebase is downloaded until this panel is opened or Team sync was left on.
 */
import React, { useEffect, useState } from "react";
import { LogIn, LogOut, Trash2, UserPlus, Users, X } from "lucide-react";
import {
  TEAM_LIMITS,
  TeamSyncState,
  cleanEmail,
  createTeam,
  disableTeamSync,
  enableTeamSync,
  isTeamOwner,
  isTeamSyncAvailable,
  loginGoogle,
  logoutGoogle,
  openTeamSync,
  ownsATeam,
  saveMembers,
  useTeamStatus,
} from "../lib/teamSync";
import { useTeamSettings } from "../lib/teamSyncSettings";
import { openAccount, useAuth } from "../lib/auth";
import { REQUIRE_EMAIL_VERIFICATION } from "../lib/firebase";
import type { TeamInfo } from "../lib/teamSyncCore";

// 2026-11-22 (Mira): "Sync" instead of "Team" — sync now turns on by itself after a Google login (personal sync).
const STATE_LABEL: Record<TeamSyncState, string> = {
  off: "Sync: off",
  loading: "Sync: one moment…",
  login: "Sync: log in",
  connecting: "Sync: connecting…",
  syncing: "Sync: syncing…",
  synced: "Sync: synced",
  offline: "Sync: offline",
  error: "Sync: error",
};

const STATE_DOT: Record<TeamSyncState, string> = {
  off: "bg-fg-subtle",
  loading: "bg-fg-subtle",
  login: "bg-warn",
  connecting: "bg-warn",
  syncing: "bg-accent",
  synced: "bg-ok",
  offline: "bg-warn",
  error: "bg-live",
};

export const TeamSyncPanel: React.FC = () => {
  const status = useTeamStatus();
  const auth = useAuth(); // 2026-11-22: to explain a not-yet-verified email + password login
  const settings = useTeamSettings();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [teamName, setTeamName] = useState("");
  const [newMember, setNewMember] = useState("");

  useEffect(() => {
    if (open) void openTeamSync();
  }, [open]);

  if (!isTeamSyncAvailable()) return null;

  // Left on, but nobody is logged in to Google (yet): say so on the chip.
  const shownState: TeamSyncState = settings.enabled && status.state === "off" ? "login" : status.state;
  const on = settings.enabled;
  const team: TeamInfo | null = on ? status.team : null;
  const lastSync = status.lastSync ? new Date(status.lastSync).toLocaleTimeString() : null;

  const run = async (job: () => Promise<{ ok: boolean; error?: string } | void>, okText?: string) => {
    if (busy) return;
    setBusy(true);
    setMsg(null);
    try {
      const r = await job();
      if (r && !r.ok) setMsg(r.error || "That did not go through.");
      else if (okText) setMsg(okText);
    } finally {
      setBusy(false);
    }
  };

  const turnOn = (t: TeamInfo) => {
    const text =
      `This adds to the team "${t.name}" all songs in this browser, and downloads the team's songs here. ` +
      "All members can see and edit these songs. While this is on, CouchDB sync leaves out songs. Continue?";
    if (!window.confirm(text)) return;
    void run(() => enableTeamSync(t), "Team sync is on.");
  };

  const turnOff = () => {
    disableTeamSync();
    setMsg("Sync is off. The songs are still saved in this browser and in the cloud. It will not turn on by itself until you turn it on again.");
  };

  const addMember = () => {
    if (!team) return;
    const e = cleanEmail(newMember);
    if (!e) return setMsg("The email is not valid. Enter the full Gmail address.");
    if (team.memberEmails.includes(e)) return setMsg("That email is already a member.");
    if (team.memberEmails.length >= TEAM_LIMITS.MAX_MEMBERS) return setMsg(`Up to ${TEAM_LIMITS.MAX_MEMBERS} members per team.`);
    void run(async () => {
      const r = await saveMembers(team, [...team.memberEmails, e]);
      if (r.ok) setNewMember("");
      return r;
    }, `Added ${e}. They should log in with Google in the app and turn on Team sync.`);
  };

  const removeMember = (email: string) => {
    if (!team) return;
    if (!window.confirm(`Remove ${email} from the team? Songs they already downloaded will stay in their browser.`)) return;
    void run(() => saveMembers(team, team.memberEmails.filter((m) => m !== email)), `Removed ${email}.`);
  };

  const owner = isTeamOwner(team);
  const inputCls = "input w-full text-xs";

  return (
    <div className="text-xs">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        className="tap-target inline-flex items-center gap-1.5 px-2 py-1 rounded-md border border-line bg-surface-2 hover:bg-surface-3 text-fg-muted"
        title={status.message || (lastSync ? `Last sync: ${lastSync}` : "Sync songs with a Google account")}
        data-testid="team-status"
        aria-expanded={open}
      >
        <Users className="w-3.5 h-3.5" />
        <span className={`w-2 h-2 rounded-full ${STATE_DOT[shownState]}`} />
        {STATE_LABEL[shownState]}
        {on && status.pending > 0 ? <span className="text-fg-subtle"> · {status.pending} not sent yet</span> : null}
        {shownState === "synced" && lastSync ? <span className="text-fg-subtle"> · {lastSync}</span> : null}
      </button>

      {open && (
        <div className="mt-1.5 p-2.5 rounded-lg border border-line bg-surface-2 space-y-2" data-testid="team-panel">
          <div className="flex items-center justify-between">
            <strong className="text-fg">Song sync</strong>
            <button type="button" onClick={() => setOpen(false)} className="tap-target p-1 text-fg-subtle hover:text-fg" aria-label="Close">
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
          <p className="text-fg-subtle">
            After you log in with Google, your songs sync by themselves, so all your devices have the same songs. They are always saved in this browser first, so it works without internet and syncs once you are online. You can also add teammates so the whole team shares one set of songs.
          </p>

          {!status.email && auth.status === "user" && !auth.verified ? (
            // 2026-11-22 (Mira): email + password account not verified yet: Firestore refuses it, so say why.
            <div className="space-y-1.5" data-testid="team-unverified">
              {REQUIRE_EMAIL_VERIFICATION ? (
                <>
                  <p className="text-fg-muted">Please verify your email first (<strong className="text-fg break-all">{auth.name}</strong>) with the link we sent, then your songs will sync.</p>
                  <button type="button" onClick={openAccount} className="btn btn-secondary btn-sm">
                    Open Account
                  </button>
                </>
              ) : (
                <p className="text-fg-muted">For now, only Google accounts can sync songs. Your songs are still saved in this browser.</p>
              )}
            </div>
          ) : !status.email ? (
            <button type="button" onClick={() => void run(loginGoogle)} disabled={busy || status.state === "loading"} className="btn btn-primary btn-sm" data-testid="team-login">
              <LogIn className="w-3.5 h-3.5" /> {busy ? "One moment…" : "Login with Google"}
            </button>
          ) : (
            <>
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-fg-muted">
                  Logged in: <strong className="text-fg break-all" data-testid="team-user">{status.email}</strong>
                </span>
                <button type="button" onClick={() => void run(logoutGoogle)} disabled={busy} className="btn btn-secondary btn-sm" data-testid="team-logout">
                  <LogOut className="w-3.5 h-3.5" /> Logout
                </button>
              </div>

              {on ? (
                <div className="space-y-1.5 rounded-md border border-line p-2" data-testid="team-on">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-fg-muted">
                      {team && team.memberEmails.length > 1 ? (
                        <>
                          Team: <strong className="text-fg">{team.name}</strong>
                        </>
                      ) : team && owner ? (
                        "Synced to your Google account."
                      ) : (
                        <>
                          Team: <strong className="text-fg">{team?.name || settings.teamName}</strong>
                        </>
                      )}
                    </span>
                    <button type="button" onClick={turnOff} className="btn btn-secondary btn-sm" data-testid="team-off">
                      Turn off
                    </button>
                  </div>
                  {/* 2026-12-02 (Jarvis): song limit (review #9) */}
                  {typeof status.songCount === "number" && (
                    <p className={status.songCount >= TEAM_LIMITS.MAX_SONGS ? "text-warn-text" : "text-fg-subtle"} data-testid="team-song-count">
                      Songs in sync: {status.songCount.toLocaleString()} / {TEAM_LIMITS.MAX_SONGS.toLocaleString()}
                    </p>
                  )}
                  {status.pending > 0 && (
                    <p className="text-fg-muted" data-testid="team-pending">
                      {status.pending} change(s) not sent yet. They are safe in this browser and will be sent when the internet is back.
                    </p>
                  )}
                  {team && team.memberEmails.length > 0 && (
                    <div className="space-y-1">
                      <div className="text-fg-muted">
                        In this sync ({team.memberEmails.length}/{TEAM_LIMITS.MAX_MEMBERS})
                        {owner && team.memberEmails.length === 1 ? " · optional: add a teammate's Gmail so the team shares one set of songs" : ""}
                      </div>
                      <ul className="space-y-0.5" data-testid="team-members">
                        {team.memberEmails.map((m) => (
                          <li key={m} className="flex items-center gap-1.5">
                            <span className="text-fg break-all">{m}</span>
                            {m === team.ownerEmail && <span className="text-fg-subtle">(owner)</span>}
                            {owner && m !== team.ownerEmail && (
                              <button type="button" onClick={() => removeMember(m)} disabled={busy} className="tap-target p-1 text-fg-subtle hover:text-live" aria-label={`Remove ${m}`} title="Remove from team">
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            )}
                          </li>
                        ))}
                      </ul>
                      {owner ? (
                        <div className="flex gap-1.5">
                          <input
                            className={inputCls}
                            type="email"
                            value={newMember}
                            onChange={(e) => setNewMember(e.target.value)}
                            onKeyDown={(e) => e.key === "Enter" && !busy && addMember()}
                            placeholder="Teammate's Gmail (e.g. juan@gmail.com)"
                            aria-label="New member's Gmail"
                            data-testid="team-member-input"
                          />
                          <button type="button" onClick={addMember} disabled={busy} className="btn btn-primary btn-sm shrink-0" data-testid="team-member-add">
                            <UserPlus className="w-3.5 h-3.5" /> Add
                          </button>
                        </div>
                      ) : (
                        <p className="text-fg-subtle">Only the team owner can add and remove members.</p>
                      )}
                    </div>
                  )}
                </div>
              ) : (
                <div className="space-y-1.5 rounded-md border border-line p-2" data-testid="team-choose">
                  {status.teams.length > 0 ? (
                    <ul className="space-y-1">
                      {status.teams.map((t) => (
                        <li key={t.id} className="flex flex-wrap items-center gap-2">
                          <span className="text-fg-muted">
                            <strong className="text-fg">{t.name}</strong> · {t.memberEmails.length} member
                          </span>
                          <button type="button" onClick={() => turnOn(t)} disabled={busy} className="btn btn-primary btn-sm" data-testid="team-on-btn">
                            <Users className="w-3.5 h-3.5" /> Turn on sync
                          </button>
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <p className="text-fg-subtle">No sync yet. Create one below, or give your Gmail to a team owner so they can add you.</p>
                  )}
                  {!ownsATeam() && (
                    <div className="flex gap-1.5">
                      <input
                        className={inputCls}
                        value={teamName}
                        maxLength={TEAM_LIMITS.MAX_NAME}
                        onChange={(e) => setTeamName(e.target.value)}
                        onKeyDown={(e) => e.key === "Enter" && !busy && void run(() => createTeam(teamName), "Team created. Turn on sync to start.")}
                        placeholder="Team name (e.g. church name)"
                        aria-label="New team name"
                        data-testid="team-name-input"
                      />
                      <button type="button" onClick={() => void run(() => createTeam(teamName), "Team created. Turn on sync to start.")} disabled={busy} className="btn btn-secondary btn-sm shrink-0" data-testid="team-create">
                        Create team
                      </button>
                    </div>
                  )}
                </div>
              )}
            </>
          )}

          {status.message && <p className="text-warn-text" data-testid="team-error">{status.message}</p>}
          {msg && <p role="status" className="text-fg" data-testid="team-msg">{msg}</p>}
        </div>
      )}
    </div>
  );
};
