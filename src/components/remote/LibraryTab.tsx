// 2026-12-02 (Jarvis): moved verbatim from RemoteControl.tsx (review #10: split the big file). No behavior change.
import React, { useEffect, useState } from "react";
import { Play, Music2, Plus, Search, BookOpen } from "lucide-react";
import type { RemoteCmd, RemoteLibrary, BibleLookupResult } from "../../lib/remoteLink";
import { BIBLE_BOOKS } from "../../lib/bibleBooks";
import { NewSongSheet } from "./NewSongSheet";

// 2026-11-08 (Mira): Library tab — add songs / Bible verses to the schedule (or LIVE) from the phone.
export const LibraryTab: React.FC<{
  library: RemoteLibrary | null;
  lookup: BibleLookupResult | null;
  cmd: (c: RemoteCmd) => void;
  disabled: boolean;
  toast: (t: string) => void;
}> = ({ library, lookup, cmd, disabled, toast }) => {
  const [part, setPart] = useState<"songs" | "bible">("songs");
  return (
    <div className="mx-auto max-w-xl p-3">
      <div className="seg mb-3 grid grid-cols-2" role="group" aria-label="Library">
        <button onClick={() => setPart("songs")} aria-pressed={part === "songs"} className="seg-item min-h-11">
          <Music2 className="h-4 w-4" /> Songs
        </button>
        <button onClick={() => setPart("bible")} aria-pressed={part === "bible"} className="seg-item min-h-11" data-testid="remote-lib-bible">
          <BookOpen className="h-4 w-4" /> Bible
        </button>
      </div>
      {!library ? (
        <p className="p-4 text-center text-sm text-fg-muted">Hinihintay ang listahan mula sa laptop…</p>
      ) : part === "songs" ? (
        <SongsPart library={library} cmd={cmd} disabled={disabled} toast={toast} />
      ) : (
        <BiblePart library={library} lookup={lookup} cmd={cmd} disabled={disabled} toast={toast} />
      )}
    </div>
  );
};

const MAX_SONG_ROWS = 150;

const SongsPart: React.FC<{ library: RemoteLibrary; cmd: (c: RemoteCmd) => void; disabled: boolean; toast: (t: string) => void }> = ({ library, cmd, disabled, toast }) => {
  const [q, setQ] = useState("");
  const [filter, setFilter] = useState<"all" | "mine" | "hymns" | "chords">("all");
  const [adding, setAdding] = useState(false); // 2026-12-09 (Mira): "+ Bago" → NewSongSheet
  const ql = q.trim().toLowerCase();
  const list = library.songs.filter(
    (s) =>
      (filter === "all" || (filter === "mine" && s.mine) || (filter === "hymns" && !s.mine) || (filter === "chords" && s.chords)) &&
      (!ql || s.title.toLowerCase().includes(ql) || (s.author || "").toLowerCase().includes(ql)),
  );
  const chip = (id: typeof filter, label: string) => (
    <button key={id} onClick={() => setFilter(id)} aria-pressed={filter === id} className={`min-h-9 rounded-full border px-3 text-xs ${filter === id ? "border-accent/40 bg-accent-soft font-semibold text-accent-text" : "border-line text-fg-muted"}`}>
      {label}
    </button>
  );
  return (
    <div className="space-y-2">
      <div className="flex gap-2">
        <label className="relative block min-w-0 flex-1">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-fg-subtle" />
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Hanapin ang kanta…" className="input h-11 w-full pl-9 text-base" aria-label="Hanapin ang kanta" data-testid="remote-song-search" />
        </label>
        {/* 2026-12-09 (Mira): new song from the phone — the search text becomes its title */}
        <button disabled={disabled} onClick={() => setAdding(true)} className="btn btn-primary h-11 shrink-0 px-3" aria-label="Bagong kanta" data-testid="remote-newsong-open">
          <Plus className="h-4 w-4" /> Bago
        </button>
      </div>
      {adding && (
        <NewSongSheet
          library={library}
          initialTitle={q.trim()}
          cmd={cmd}
          disabled={disabled}
          toast={toast}
          onClose={(saved) => {
            setAdding(false);
            // show the new song in the list (it appears once the laptop has saved it)
            if (saved) {
              setQ(saved);
              setFilter("all");
            }
          }}
        />
      )}
      <div className="flex flex-wrap gap-1.5">
        {chip("all", "Lahat")}
        {chip("mine", "My Songs")}
        {chip("hymns", "Hymns")}
        {chip("chords", "♪ May chords")}
      </div>
      {list.length === 0 && <p className="p-4 text-center text-sm text-fg-muted">Walang kanta na tugma.</p>}
      <div className="space-y-1.5">
        {list.slice(0, MAX_SONG_ROWS).map((s) => (
          <div key={s.id} className="flex min-h-[56px] items-center gap-2 rounded-lg border border-line bg-surface px-3 py-1.5" data-testid="remote-song-row">
            <div className="min-w-0 flex-1">
              <div className="truncate text-[15px] font-medium">
                {s.title} {s.chords && <span className="text-amber-400" title="May chords">♪</span>}
              </div>
              <div className="truncate text-xs text-fg-subtle">
                {[s.mine ? "" : "Hymn", s.key ? `Key ${s.key}` : "", s.author || "", `${s.slides} slides`].filter(Boolean).join(" · ")}
              </div>
            </div>
            <button
              disabled={disabled}
              onClick={() => {
                cmd({ type: "add-song", songId: s.id, live: false });
                toast(`Naidagdag: ${s.title}`);
              }}
              className="btn btn-secondary h-11 shrink-0 px-3"
              aria-label={`Add: ${s.title}`}
            >
              <Plus className="h-4 w-4" /> Add
            </button>
            <button
              disabled={disabled}
              onClick={() => {
                cmd({ type: "add-song", songId: s.id, live: true });
                toast(`LIVE: ${s.title}`);
              }}
              className="btn btn-icon h-11 w-11 shrink-0 rounded-full bg-live text-white"
              aria-label={`Add + LIVE: ${s.title}`}
            >
              <Play className="h-4 w-4 fill-current" />
            </button>
          </div>
        ))}
      </div>
      {list.length > MAX_SONG_ROWS && <p className="p-2 text-center text-xs text-fg-subtle">{list.length - MAX_SONG_ROWS} pa — mag-search para makita.</p>}
    </div>
  );
};

const BiblePart: React.FC<{ library: RemoteLibrary; lookup: BibleLookupResult | null; cmd: (c: RemoteCmd) => void; disabled: boolean; toast: (t: string) => void }> = ({
  library,
  lookup,
  cmd,
  disabled,
  toast,
}) => {
  const [bibleId, setBibleId] = useState(library.bibles[0]?.id || "");
  const [ref, setRef] = useState("");
  const [myReq, setMyReq] = useState("");
  const [result, setResult] = useState<BibleLookupResult | null>(null);
  const [picked, setPicked] = useState<Set<number>>(new Set());
  const [browsing, setBrowsing] = useState(false);
  useEffect(() => {
    if (!library.bibles.some((b) => b.id === bibleId)) setBibleId(library.bibles[0]?.id || "");
  }, [library.bibles, bibleId]);
  // only this phone's own answer (other phones may be looking up too)
  useEffect(() => {
    if (lookup && lookup.reqId === myReq) {
      setResult(lookup);
      setPicked(new Set());
    }
  }, [lookup, myReq]);

  if (library.bibles.length === 0)
    return <p className="notice-info text-sm">Walang naka-import na Bible sa laptop. Sa laptop: Simulator → Bibles → Import Bible (hal. Ang Dating Biblia, KJV).</p>;

  const ask = (q: { ref?: string; book?: number; chapter?: number }) => {
    const reqId = `r${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
    setMyReq(reqId);
    setBrowsing(false);
    cmd({ type: "bible-lookup", reqId, bibleId, ...q });
  };
  const shown = result?.ok ? result.verses || [] : [];
  const chosen = shown.filter((v) => picked.has(v.v));
  const use = (chosen.length ? chosen : shown).slice(0, 60);
  const send = (live: boolean) => {
    if (!result?.ok || result.book === undefined || !result.chapter || use.length === 0) return;
    cmd({ type: "add-verses", bibleId: result.bibleId || bibleId, book: result.book, chapter: result.chapter, verses: use.map((v) => v.v), live });
    toast(`${live ? "LIVE" : "Naidagdag"}: ${result.bookName} ${result.chapter} (${use.length} verse${use.length > 1 ? "s" : ""})`);
    setPicked(new Set());
  };
  const isTl = library.bibles.find((b) => b.id === bibleId)?.language === "tl";

  return (
    <div className="space-y-2 pb-20">
      {library.bibles.length > 1 && (
        <div className="flex flex-wrap gap-1.5">
          {library.bibles.map((b) => (
            <button key={b.id} onClick={() => setBibleId(b.id)} aria-pressed={bibleId === b.id} className={`min-h-9 rounded-full border px-3 text-xs ${bibleId === b.id ? "border-accent/40 bg-accent-soft font-semibold text-accent-text" : "border-line text-fg-muted"}`}>
              {b.shortName}
            </button>
          ))}
        </div>
      )}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (ref.trim()) ask({ ref: ref.trim() });
        }}
        className="flex gap-2"
      >
        <input value={ref} onChange={(e) => setRef(e.target.value)} placeholder="Juan 3:16, Awit 23…" className="input h-11 min-w-0 flex-1 text-base" aria-label="Bible reference" data-testid="remote-bible-ref" />
        <button type="submit" disabled={disabled || !ref.trim()} className="btn btn-primary h-11 px-4">
          <Search className="h-4 w-4" />
        </button>
        <button type="button" onClick={() => setBrowsing((b) => !b)} aria-pressed={browsing} className="btn btn-secondary h-11 px-3">
          Aklat
        </button>
      </form>

      {browsing && (
        <div className="grid grid-cols-3 gap-1">
          {BIBLE_BOOKS.map((bk, i) => (
            <button key={i} disabled={disabled} onClick={() => ask({ book: i, chapter: 1 })} className="min-h-11 truncate rounded-md border border-line bg-surface px-1 text-xs">
              {isTl ? bk[1] : bk[0]}
            </button>
          ))}
        </div>
      )}

      {myReq && !result && <p className="p-3 text-center text-sm text-fg-muted">Hinahanap…</p>}
      {result && !result.ok && <p className="notice-warn text-sm">{result.error}</p>}
      {result?.ok && !browsing && (
        <>
          <div className="flex items-center gap-2 pt-1">
            <span className="min-w-0 flex-1 truncate text-sm font-semibold text-accent-text">
              {result.bookName} {result.chapter} <span className="font-normal text-fg-subtle">({result.bibleShort})</span>
            </span>
            {result.chapterCount && result.chapterCount > 1 && (
              <select
                value={result.chapter}
                onChange={(e) => ask({ book: result.book, chapter: Number(e.target.value) })}
                className="input h-10 w-24 text-sm"
                aria-label="Kabanata"
              >
                {Array.from({ length: result.chapterCount }, (_, i) => (
                  <option key={i} value={i + 1}>
                    Kab. {i + 1}
                  </option>
                ))}
              </select>
            )}
          </div>
          <p className="px-1 text-xs text-fg-subtle">Tap ang verse para piliin. Walang pinili = lahat ng nakalista (hanggang 60).</p>
          <div className="space-y-1">
            {shown.map((v) => {
              const on = picked.has(v.v);
              return (
                <button
                  key={v.v}
                  onClick={() =>
                    setPicked((s) => {
                      const n = new Set(s);
                      n.has(v.v) ? n.delete(v.v) : n.add(v.v);
                      return n;
                    })
                  }
                  aria-pressed={on}
                  className={`flex w-full gap-2 rounded-lg border px-3 py-2 text-left text-sm ${on ? "border-accent/50 bg-accent-soft" : "border-line bg-surface"}`}
                  data-testid="remote-verse"
                >
                  <span className="w-6 shrink-0 font-mono text-xs text-fg-subtle">{v.v}</span>
                  <span className="min-w-0 flex-1">{v.text}</span>
                </button>
              );
            })}
          </div>
          {/* actions stay above the bottom tabs */}
          <div className="fixed inset-x-0 bottom-[calc(3.5rem+env(safe-area-inset-bottom))] z-[2] flex gap-2 border-t border-line bg-surface/95 p-2 backdrop-blur">
            <button disabled={disabled || use.length === 0} onClick={() => send(false)} className="btn btn-secondary h-12 flex-1" data-testid="remote-verses-add">
              <Plus className="h-4 w-4" /> Add {chosen.length ? `(${chosen.length})` : "lahat"}
            </button>
            <button disabled={disabled || use.length === 0} onClick={() => send(true)} className="btn h-12 flex-1 bg-live text-white" data-testid="remote-verses-live">
              <Play className="h-4 w-4 fill-current" /> LIVE {chosen.length ? `(${chosen.length})` : "lahat"}
            </button>
          </div>
        </>
      )}
    </div>
  );
};
