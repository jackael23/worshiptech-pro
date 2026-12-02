// 2026-12-02 (Jarvis): moved verbatim from RemoteControl.tsx (review #10: split the big file). No behavior change.
import React, { useState } from "react";
import { X, Check } from "lucide-react";
import type { RemoteCmd, RemoteSnapshot, RemoteLibrary, RemoteBackground } from "../../lib/remoteLink";

/** Lyrics background from the phone: one schedule item, or the whole schedule (every item now + the ones added later). */
export const BackgroundSheet: React.FC<{ snap: RemoteSnapshot | null; library: RemoteLibrary | null; cmd: (c: RemoteCmd) => void; disabled: boolean; onClose: () => void }> = ({ snap, library, cmd, disabled, onClose }) => {
  const [scope, setScope] = useState<"item" | "all">("item");
  const items = snap?.schedule ?? [];
  // default target: the item on air, else the one selected on the laptop
  const onAirId = snap?.live.isLive ? snap.live.activeScheduleItemId : null;
  const fallbackId = (onAirId && items.some((i) => i.id === onAirId) ? onAirId : snap?.selected.itemId) || items[0]?.id || "";
  const [picked, setPicked] = useState("");
  const target = items.find((i) => i.id === picked) ?? items.find((i) => i.id === fallbackId);
  const all = scope === "all";
  const current = all ? snap?.allBg ?? null : target?.bg ?? null;
  const backgrounds = library?.backgrounds;
  const canPick = !disabled && (all || !!target);
  const pick = (bgId: string | null) => {
    if (!canPick) return;
    cmd(all ? { type: "set-bg", scope: "all", bgId } : { type: "set-bg", scope: "item", itemId: target!.id, bgId });
  };
  const tile = (b: RemoteBackground) => {
    const selected = current === b.id;
    return (
      <button
        key={b.id}
        onClick={() => pick(b.id)}
        disabled={!canPick}
        aria-pressed={selected}
        aria-label={`Background: ${b.name}${b.kind === "video" ? " (video)" : ""}`}
        className={`relative overflow-hidden rounded-lg border text-left disabled:opacity-50 ${selected ? "border-accent ring-2 ring-accent" : "border-line"}`}
        data-bg-id={b.id}
      >
        <div className="aspect-video bg-black" style={b.css ? { background: b.css } : undefined}>
          {b.thumb && <img src={b.thumb} alt="" className="h-full w-full object-cover" draggable={false} />}
        </div>
        {b.kind === "video" && <span className="absolute left-1 top-1 rounded bg-black/70 px-1 font-mono text-[10px] text-white">VIDEO</span>}
        {selected && (
          <span className="absolute right-1 top-1 grid h-5 w-5 place-items-center rounded-full bg-accent text-on-accent">
            <Check className="h-3 w-3" />
          </span>
        )}
        <div className="truncate bg-surface-2 px-1.5 py-1 text-[11px] text-fg">{b.name}</div>
      </button>
    );
  };
  const uploads = backgrounds?.filter((b) => b.kind !== "built-in") ?? [];
  const builtIn = backgrounds?.filter((b) => b.kind === "built-in") ?? [];

  return (
    <div className="fixed inset-0 z-40 flex flex-col bg-canvas text-fg" role="dialog" aria-modal="true" aria-label="Background ng lyrics" data-testid="remote-bg-sheet">
      <header className="flex shrink-0 items-center gap-2 px-5 pb-2 pt-[max(1.25rem,env(safe-area-inset-top))]">
        <h1 className="min-w-0 flex-1 truncate font-display text-[22px] font-medium leading-tight tracking-tight">Background ng lyrics</h1>
        <button onClick={onClose} className="btn btn-ghost btn-icon touch-44 -mr-2 shrink-0" aria-label="Isara" data-testid="remote-bg-close">
          <X className="h-5 w-5" />
        </button>
      </header>
      <div className="min-h-0 flex-1 space-y-3 overflow-y-auto px-4 pb-[max(1rem,env(safe-area-inset-bottom))]">
        <div className="seg grid grid-cols-2" role="group" aria-label="Para saan ang background">
          <button onClick={() => setScope("item")} aria-pressed={!all} className="seg-item min-h-11" data-testid="remote-bg-scope-item">
            Isang kanta / item
          </button>
          <button onClick={() => setScope("all")} aria-pressed={all} className="seg-item min-h-11" data-testid="remote-bg-scope-all">
            Buong schedule
          </button>
        </div>

        {all ? (
          <p className="text-xs text-fg-muted">Lahat ng {items.length} item sa schedule, pati ang mga idadagdag pa. Ang PowerPoint slides na may sariling larawan ay hindi nagbabago.</p>
        ) : items.length === 0 ? (
          <p className="notice-info text-sm">Walang laman ang schedule.</p>
        ) : (
          <label className="block text-xs text-fg-muted">
            Para sa
            <select value={target?.id ?? ""} onChange={(e) => setPicked(e.target.value)} className="input mt-1 h-12 w-full text-base" data-testid="remote-bg-item">
              {items.map((i, n) => (
                <option key={i.id} value={i.id}>
                  {n + 1}. {i.title}
                  {i.id === onAirId ? " (LIVE)" : ""}
                </option>
              ))}
            </select>
          </label>
        )}

        {disabled && <p className="notice-warn text-sm">Hindi konektado sa laptop.</p>}

        {!backgrounds ? (
          <p className="notice-info text-sm">Hinihintay ang listahan ng background mula sa laptop. Kung matagal, i-reload ang app sa laptop.</p>
        ) : (
          <>
            {uploads.length > 0 && (
              <div>
                <div className="eyebrow mb-1.5">Mga upload sa laptop</div>
                <div className="grid grid-cols-3 gap-2" data-testid="remote-bg-uploads">
                  {uploads.map(tile)}
                </div>
              </div>
            )}
            <div>
              <div className="eyebrow mb-1.5">Kasama sa app</div>
              <div className="grid grid-cols-3 gap-2" data-testid="remote-bg-builtin">
                {builtIn.map(tile)}
              </div>
            </div>
            {uploads.length === 0 && <p className="text-xs text-fg-subtle">Para sa sariling larawan o video: i-upload muna sa Media tab ng laptop, tapos lalabas dito.</p>}
          </>
        )}

        <button onClick={() => pick(null)} disabled={!canPick} className="btn btn-secondary h-12 w-full rounded-xl text-sm" data-testid="remote-bg-remove">
          <X className="h-4 w-4" />
          Alisin ang background{all ? " ng lahat" : ""}
        </button>
      </div>
    </div>
  );
};
