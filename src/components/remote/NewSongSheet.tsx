// 2026-12-09 (Mira): type a NEW song on the phone (Library → Songs → "+ Bago"). The laptop saves it in
// My Songs (command "new-song"), then adds it to the schedule / LIVE if asked. Same lyrics rules as the laptop.
import React, { useState } from "react";
import { X, Plus, Play, Save } from "lucide-react";
import type { RemoteCmd, RemoteLibrary } from "../../lib/remoteLink";
import { REMOTE_SONG_LIMITS } from "../../lib/remoteLink";
import { parseLyrics } from "../../lib/lyricsParser";

export const NewSongSheet: React.FC<{
  library: RemoteLibrary;
  initialTitle: string;
  cmd: (c: RemoteCmd) => void;
  disabled: boolean;
  toast: (t: string) => void;
  /** title = the saved song's title (so the list can show it), or undefined when cancelled */
  onClose: (savedTitle?: string) => void;
}> = ({ library, initialTitle, cmd, disabled, toast, onClose }) => {
  const [title, setTitle] = useState(initialTitle.slice(0, REMOTE_SONG_LIMITS.TITLE));
  const [lyrics, setLyrics] = useState("");
  const [key, setKey] = useState("");
  const [author, setAuthor] = useState("");
  const slides = lyrics.trim() ? parseLyrics(lyrics).length : 0;
  const t = title.trim();
  const same = t && library.songs.some((s) => s.title.trim().toLowerCase() === t.toLowerCase());
  const ok = !disabled && !!t && slides > 0;

  const save = (then: "none" | "add" | "live") => {
    if (!ok) return;
    cmd({ type: "new-song", title: t, author: author.trim(), key: key.trim(), lyrics, then });
    toast(then === "live" ? `Na-save + LIVE: ${t}` : then === "add" ? `Na-save + naidagdag: ${t}` : `Na-save sa My Songs: ${t}`);
    onClose(t);
  };
  const close = () => {
    // don't lose a song typed on a small screen by one wrong tap
    if (lyrics.trim() && !window.confirm("Itapon ang na-type na kanta?")) return;
    onClose();
  };

  return (
    <div className="fixed inset-0 z-40 flex flex-col bg-canvas text-fg" role="dialog" aria-modal="true" aria-label="Bagong kanta" data-testid="remote-newsong-sheet">
      <header className="flex shrink-0 items-center gap-2 px-5 pb-2 pt-[max(1.25rem,env(safe-area-inset-top))]">
        <h1 className="min-w-0 flex-1 truncate font-display text-[22px] font-medium leading-tight tracking-tight">Bagong kanta</h1>
        <button onClick={close} className="btn btn-ghost btn-icon touch-44 -mr-2 shrink-0" aria-label="Isara" data-testid="remote-newsong-close">
          <X className="h-5 w-5" />
        </button>
      </header>
      <div className="min-h-0 flex-1 space-y-3 overflow-y-auto px-4 pb-3">
        <label className="block space-y-1">
          <span className="text-xs font-medium text-fg-muted">Title</span>
          <input
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            maxLength={REMOTE_SONG_LIMITS.TITLE}
            className="input h-11 w-full text-base"
            placeholder="Pangalan ng kanta"
            data-testid="remote-newsong-title"
          />
        </label>
        {same && <p className="notice-info text-xs">May kanta nang ganitong title. Ok lang — magkakaroon ng dalawa.</p>}
        <div className="flex gap-2">
          <label className="block w-24 shrink-0 space-y-1">
            <span className="text-xs font-medium text-fg-muted">Key</span>
            <input value={key} onChange={(e) => setKey(e.target.value)} maxLength={8} className="input h-11 w-full text-base" placeholder="G" autoCapitalize="characters" data-testid="remote-newsong-key" />
          </label>
          <label className="block min-w-0 flex-1 space-y-1">
            <span className="text-xs font-medium text-fg-muted">Author (optional)</span>
            <input value={author} onChange={(e) => setAuthor(e.target.value)} maxLength={REMOTE_SONG_LIMITS.FIELD} className="input h-11 w-full text-base" data-testid="remote-newsong-author" />
          </label>
        </div>
        <label className="block space-y-1">
          <span className="text-xs font-medium text-fg-muted">Lyrics</span>
          <textarea
            value={lyrics}
            onChange={(e) => setLyrics(e.target.value)}
            maxLength={REMOTE_SONG_LIMITS.LYRICS}
            rows={12}
            className="input min-h-[40vh] w-full py-2 text-base leading-snug"
            placeholder={"Verse 1\nUnang linya\nIkalawang linya\n\nChorus\n…"}
            data-testid="remote-newsong-lyrics"
          />
        </label>
        <p className="px-1 text-xs text-fg-subtle">
          Blank line = bagong slide. Pwede ang "Verse 1", "Chorus" bilang label, at chords na [G] sa loob ng linya.
          {slides > 0 && <span className="font-medium text-fg-muted"> · {slides} slide{slides > 1 ? "s" : ""}</span>}
        </p>
        <p className="px-1 text-xs text-fg-subtle">Mase-save ito sa My Songs ng laptop. Ang may copyright na kanta ay sakop ng CCLI license ng simbahan.</p>
      </div>
      <div className="flex shrink-0 gap-2 border-t border-line bg-surface/95 p-2 pb-[max(0.5rem,env(safe-area-inset-bottom))]">
        <button disabled={!ok} onClick={() => save("none")} className="btn btn-secondary h-12 flex-1 px-2" data-testid="remote-newsong-save">
          <Save className="h-4 w-4" /> I-save
        </button>
        <button disabled={!ok} onClick={() => save("add")} className="btn btn-primary h-12 flex-1 px-2" data-testid="remote-newsong-add">
          <Plus className="h-4 w-4" /> Add
        </button>
        <button disabled={!ok} onClick={() => save("live")} className="btn h-12 flex-1 bg-live px-2 text-white" data-testid="remote-newsong-live">
          <Play className="h-4 w-4 fill-current" /> LIVE
        </button>
      </div>
    </div>
  );
};
