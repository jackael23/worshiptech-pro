// 2026-12-02 (Jarvis): moved verbatim from RemoteControl.tsx (review #10: split the big file). No behavior change.
import React, { useEffect, useRef, useState } from "react";
import { Play, Image as ImageIcon, Plus, ArrowUp, ArrowDown, Trash2, X, Pencil, GripVertical } from "lucide-react";
import type { TabProps } from "./shared";
import { SlideEditDialog } from "../SlideEditDialog";
import { REMOTE_EDIT_MAX } from "../../lib/remoteLink";
import type { RemoteLibrary } from "../../lib/remoteLink";
import { moveItem, useDragReorder } from "../../lib/dragReorder";

// 2026-12-13 (Mira): + library (backgrounds for the ✏️ edit box's Itsura tab)
export const ScheduleTab: React.FC<TabProps & { onAdd: () => void; library?: RemoteLibrary | null }> = ({ snap, cmd, disabled, onAdd, library }) => {
  const { live, schedule, selected } = snap;
  const [open, setOpen] = useState<string | null>(live.activeScheduleItemId || selected.itemId);
  const liveRowRef = useRef<HTMLDivElement | null>(null);
  // 2026-11-08 (Mira): "Ayusin" = move / remove items (remove asks once: tap ✕, then "Tanggalin")
  const [editing, setEditing] = useState(false);
  const [confirmId, setConfirmId] = useState<string | null>(null);
  // 2026-12-08 (Mira): ✏️ = edit / split one slide (same edit box as the laptop; the laptop saves it)
  const [slideEdit, setSlideEdit] = useState<{ itemId: string; slide: number; title: string; expect: string; edit: NonNullable<(typeof schedule)[number]["slides"][number]["edit"]> } | null>(null);
  useEffect(() => {
    liveRowRef.current?.scrollIntoView({ block: "center" });
  }, []);
  // 2026-12-11 (Jarvis): drag ⋮⋮ to reorder (in "Ayusin"). The laptop does the move; until its next
  // snapshot arrives, the phone shows the new order already (`pending`), so the row does not jump back.
  const [pending, setPending] = useState<string[] | null>(null);
  useEffect(() => setPending(null), [schedule]);
  useEffect(() => {
    if (!pending) return;
    const t = setTimeout(() => setPending(null), 5000);
    return () => clearTimeout(t);
  }, [pending]);
  const list = pending ? (pending.map((id) => schedule.find((i) => i.id === id)).filter(Boolean) as typeof schedule) : schedule;
  const reorder = useDragReorder(list.length, (from, to) => {
    const it = list[from];
    if (!it) return;
    cmd({ type: "reorder", itemId: it.id, to });
    setPending(moveItem(list, from, to).map((i) => i.id));
  }, disabled);
  return (
    <div className="mx-auto max-w-xl space-y-1.5 p-3">
      <div className="flex items-center gap-2 pb-1">
        <p className="min-w-0 flex-1 px-1 text-xs text-fg-subtle">{editing ? "⋮⋮ i-drag o ↑↓ = ilipat · 🗑 = tanggalin" : "Tap = piliin (preview sa laptop) · ▶ o double-tap = LIVE"}</p>
        <button onClick={onAdd} className="btn btn-secondary h-10 shrink-0 px-3" data-testid="remote-add">
          <Plus className="h-4 w-4" /> Add
        </button>
        <button
          onClick={() => {
            setEditing((e) => !e);
            setConfirmId(null);
          }}
          aria-pressed={editing}
          className={`btn h-10 shrink-0 px-3 ${editing ? "btn-primary" : "btn-ghost"}`}
          data-testid="remote-edit-schedule"
        >
          {editing ? "Tapos" : "Ayusin"}
        </button>
      </div>
      {list.map((item, idx) => {
        const isOpen = open === item.id && !editing;
        const itemLive = live.isLive && live.activeScheduleItemId === item.id;
        if (editing)
          return (
            <div key={item.id} {...reorder.rowProps(idx)} className={`flex min-h-[52px] items-center gap-1 rounded-lg border px-2 ${itemLive ? "border-live/60" : "border-line"} bg-surface`} data-testid={`remote-edit-row-${idx}`}>
              <button
                type="button"
                {...reorder.gripProps(idx)}
                disabled={disabled || schedule.length <= 1}
                className="-ml-1 flex h-11 w-9 shrink-0 cursor-grab items-center justify-center rounded text-fg-subtle active:cursor-grabbing disabled:opacity-40"
                aria-label={`I-drag para ilipat: ${item.title}`}
                data-testid={`remote-grip-${idx}`}
              >
                <GripVertical className="h-5 w-5" />
              </button>
              <span className="w-6 shrink-0 text-right font-mono text-sm text-fg-subtle">{String(idx + 1).padStart(2, "0")}</span>
              <span className="min-w-0 flex-1 truncate px-1 text-[15px] font-medium">{item.title}</span>
              {itemLive && <span className="badge badge-live px-1 py-0 leading-4">LIVE</span>}
              {confirmId === item.id ? (
                <>
                  <button
                    disabled={disabled || schedule.length <= 1}
                    onClick={() => {
                      cmd({ type: "remove", itemId: item.id });
                      setConfirmId(null);
                    }}
                    className="btn h-10 shrink-0 bg-live px-3 text-white"
                    data-testid={`remote-remove-confirm-${idx}`}
                  >
                    Tanggalin
                  </button>
                  <button onClick={() => setConfirmId(null)} className="btn btn-ghost btn-icon h-10 w-10 shrink-0" aria-label="Huwag">
                    <X className="h-4 w-4" />
                  </button>
                </>
              ) : (
                <>
                  <button disabled={disabled || idx === 0} onClick={() => cmd({ type: "move", itemId: item.id, dir: "up" })} className="btn btn-ghost btn-icon h-11 w-11 shrink-0" aria-label={`Itaas: ${item.title}`}>
                    <ArrowUp className="h-4 w-4" />
                  </button>
                  <button disabled={disabled || idx === schedule.length - 1} onClick={() => cmd({ type: "move", itemId: item.id, dir: "down" })} className="btn btn-ghost btn-icon h-11 w-11 shrink-0" aria-label={`Ibaba: ${item.title}`}>
                    <ArrowDown className="h-4 w-4" />
                  </button>
                  <button
                    disabled={disabled || schedule.length <= 1}
                    onClick={() => setConfirmId(item.id)}
                    className="btn btn-ghost btn-icon h-11 w-11 shrink-0 text-live-text"
                    aria-label={`Tanggalin: ${item.title}`}
                    title={schedule.length <= 1 ? "Kailangang may isang item man lang" : undefined}
                    data-testid={`remote-remove-${idx}`}
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </>
              )}
            </div>
          );
        return (
          <div key={item.id} className={`overflow-hidden rounded-lg border ${itemLive ? "border-live/60" : "border-line"} bg-surface`}>
            <button
              onClick={() => setOpen(isOpen ? null : item.id)}
              aria-expanded={isOpen}
              className="flex min-h-[52px] w-full items-center gap-3 px-3 text-left"
            >
              <span className="w-6 shrink-0 text-right font-mono text-sm text-fg-subtle">{String(idx + 1).padStart(2, "0")}</span>
              <span className="min-w-0 flex-1 truncate text-[15px] font-medium">{item.title}</span>
              {itemLive && <span className="badge badge-live px-1 py-0 leading-4">LIVE</span>}
              <span className="font-mono text-xs text-fg-subtle">{item.slides.length}</span>
            </button>
            {isOpen && (
              <div className="border-t border-line">
                {item.slides.map((s, i) => {
                  const isLive = itemLive && live.activeSlideIndex === i;
                  const isSel = selected.itemId === item.id && selected.slide === i;
                  return (
                    <div
                      key={i}
                      ref={isLive ? liveRowRef : undefined}
                      onClick={() => !disabled && cmd({ type: "select", itemId: item.id, slide: i })}
                      onDoubleClick={() => !disabled && cmd({ type: "live", itemId: item.id, slide: i })}
                      className={`flex min-h-[56px] cursor-pointer select-none items-center gap-2 border-b border-line px-3 py-2 last:border-b-0 touch-manipulation ${
                        isLive ? "bg-live-soft" : isSel ? "bg-accent-soft" : ""
                      }`}
                      data-testid={`remote-slide-${item.id}-${i}`}
                    >
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-1.5 text-xs">
                          <span className="font-mono text-fg-subtle">{i + 1}</span>
                          <span className={isLive ? "font-semibold text-live-text" : isSel ? "font-semibold text-accent-text" : "text-fg-muted"}>{s.label}</span>
                          {s.hasImage && <ImageIcon className="h-3 w-3 text-fg-subtle" />}
                        </div>
                        <div className="line-clamp-2 text-sm text-fg">{s.text || (s.hasImage ? "(larawan)" : "")}</div>
                      </div>
                      {s.edit && (
                        <button
                          disabled={disabled}
                          onClick={(e) => {
                            e.stopPropagation();
                            setSlideEdit({ itemId: item.id, slide: i, title: `Slide ${i + 1} · ${s.label}`, expect: s.text, edit: s.edit! });
                          }}
                          onDoubleClick={(e) => e.stopPropagation()}
                          className="btn btn-ghost btn-icon h-11 w-11 shrink-0"
                          aria-label={`Edit: ${item.title} — ${s.label}`}
                          data-testid={`remote-slide-edit-${item.id}-${i}`}
                        >
                          <Pencil className="h-4 w-4" />
                        </button>
                      )}
                      <button
                        disabled={disabled}
                        onClick={(e) => {
                          e.stopPropagation();
                          cmd({ type: "live", itemId: item.id, slide: i });
                        }}
                        className={`btn btn-icon h-11 w-11 shrink-0 rounded-full ${isLive ? "bg-live text-white" : "btn-secondary"}`}
                        aria-label={`LIVE: ${item.title} — ${s.label}`}
                      >
                        <Play className="h-4 w-4 fill-current" />
                      </button>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        );
      })}
      {slideEdit && (
        <SlideEditDialog
          title={slideEdit.title}
          initial={slideEdit.edit.initial}
          savesTo={slideEdit.edit.savesTo}
          hasChords={slideEdit.edit.hasChords}
          // 2026-12-13 (Mira): Itsura tab — only when the laptop page is new enough to send the Global style
          look={(() => {
            const it = schedule.find((i) => i.id === slideEdit.itemId);
            return it && snap.globalStyle ? { backgrounds: library?.backgrounds ?? null, bg: it.bg ?? null, style: it.style ?? null, globalStyle: snap.globalStyle } : undefined;
          })()}
          onSaveLook={(change) => !disabled && cmd({ type: "item-look", itemId: slideEdit.itemId, ...change })}
          onClose={() => setSlideEdit(null)}
          onSave={(block) => {
            // the laptop saves it; the new slides come back with the next snapshot
            if (block.length <= REMOTE_EDIT_MAX) cmd({ type: "edit-slide", itemId: slideEdit.itemId, slide: slideEdit.slide, block, expect: slideEdit.expect });
            setSlideEdit(null);
          }}
        />
      )}
    </div>
  );
};
