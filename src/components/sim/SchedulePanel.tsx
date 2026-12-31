// 2026-12-02 (Jarvis): moved verbatim from WorkflowCanvasSimulator.tsx (review #10, Phase 1: JSX only).
// No behavior change: state and handlers stay in the Simulator and come in as props.
import React from "react";
import { Plus, Trash2, MoveUp, MoveDown, GripVertical, AlertTriangle, CalendarDays, Pencil, Minus, Scissors } from "lucide-react";
import type { LucideIcon } from "lucide-react";
import { ScheduleItem, LiveState, SlideContent } from "../../types";
import { SlideScreen } from "../SlideScreen";
import { hasFeature, planFromRoles } from "../../lib/entitlements";
import { SCALE_MIN, SCALE_MAX } from "../../lib/textStyle";
import { BASE_TEXT_SCALE, fitSlide } from "../../lib/textFit";
import { SlideEditDialog } from "../SlideEditDialog";
import type { SlideLook, SlideLookChange } from "../SlideEditDialog";
import { canSplit } from "../../lib/slideEdit";
import { LineupsModal } from "../LineupsModal";
import { ResizeHandle } from "../ResizeHandle";
import { useDragReorder } from "../../lib/dragReorder";
import { SongEditorModal } from "../SongEditorModal";
import type { SongDraft } from "../../lib/mySongsStore";

export interface SchedulePanelProps {
  schedRef: React.RefObject<HTMLElement>;
  panelVis: (p: "library" | "schedule" | "live") => string;
  scheduleItems: ScheduleItem[];
  setLineupsOpen: React.Dispatch<React.SetStateAction<boolean>>;
  setScheduleItems: React.Dispatch<React.SetStateAction<ScheduleItem[]>>;
  songEdit: { itemId: string; linked: boolean; initial: Partial<SongDraft>; };
  handleSongEditSave: (draft: SongDraft, opts?: { scheduleOnly: boolean; }) => void;
  setSongEdit: React.Dispatch<React.SetStateAction<{ itemId: string; linked: boolean; initial: Partial<SongDraft>; }>>;
  lineupsOpen: boolean;
  auth: import("../../lib/auth").AuthState;
  liveState: LiveState;
  openLineup: (items: ScheduleItem[]) => void;
  slideEdit: { itemId: string; slideIdx: number; title: string; initial: string; savesTo: "song" | "item"; hasChords: boolean; };
  setSlideEdit: React.Dispatch<React.SetStateAction<{ itemId: string; slideIdx: number; title: string; initial: string; savesTo: "song" | "item"; hasChords: boolean; }>>;
  saveSlideEdit: (itemId: string, idx: number, block: string) => void;
  /** 2026-12-13 (Mira): Itsura tab of the ✏️ edit box */
  lookFor: (itemId: string) => SlideLook | undefined;
  saveItemLook: (itemId: string, change: SlideLookChange) => void;
  songEditNotice: string;
  schedListRef: React.RefObject<HTMLDivElement>;
  layout: import("../../lib/panelLayout").PanelLayout;
  selectedScheduleIndex: number;
  typeIcon: (type: ScheduleItem["type"]) => LucideIcon;
  setSelectedScheduleIndex: React.Dispatch<React.SetStateAction<number>>;
  setSelectedSlideIndex: React.Dispatch<React.SetStateAction<number>>;
  goLiveAt: (item: ScheduleItem | undefined, slideIdx: number) => void;
  cleanTitle: (t: string) => string;
  openSongEdit: (item: ScheduleItem) => void;
  handleMoveScheduleItem: (index: number, direction: "up" | "down") => void;
  /** 2026-12-11: drag-to-reorder (grip ⋮⋮ on each row) */
  handleReorderScheduleItem: (from: number, to: number) => void;
  handleDeleteScheduleItem: (index: number) => void;
  startSchedList: () => void;
  moveSchedList: (dy: number) => void;
  setLayout: (next: import("../../lib/panelLayout").PanelLayout | ((prev: import("../../lib/panelLayout").PanelLayout) => import("../../lib/panelLayout").PanelLayout)) => void;
  currentScheduleItem: ScheduleItem;
  previewHasText: boolean;
  previewIdx: number;
  previewFit: import("../../lib/textFit").SlideFit;
  currentPreviewSlide: SlideContent;
  quickSplit: (item: ScheduleItem | undefined, idx: number) => void;
  fitNote: { text: string; warn: boolean; } | { text: string; warn?: undefined; };
  styleFor: (item?: ScheduleItem, slideIdx?: number) => import("../../types").ResolvedTextStyle;
  previewScale: number;
  handleSlideScale: (itemId: string, slideIdx: number, scale: number) => void;
  openSlideEdit: (item: ScheduleItem | undefined, idx: number) => void;
  selectedSlideIndex: number;
}

export const SchedulePanel: React.FC<SchedulePanelProps> = ({
  schedRef,
  panelVis,
  scheduleItems,
  setLineupsOpen,
  setScheduleItems,
  songEdit,
  handleSongEditSave,
  setSongEdit,
  lineupsOpen,
  auth,
  liveState,
  openLineup,
  slideEdit,
  setSlideEdit,
  saveSlideEdit,
  lookFor,
  saveItemLook,
  songEditNotice,
  schedListRef,
  layout,
  selectedScheduleIndex,
  typeIcon,
  setSelectedScheduleIndex,
  setSelectedSlideIndex,
  goLiveAt,
  cleanTitle,
  openSongEdit,
  handleMoveScheduleItem,
  handleReorderScheduleItem,
  handleDeleteScheduleItem,
  startSchedList,
  moveSchedList,
  setLayout,
  currentScheduleItem,
  previewHasText,
  previewIdx,
  previewFit,
  currentPreviewSlide,
  quickSplit,
  fitNote,
  styleFor,
  previewScale,
  handleSlideScale,
  openSlideEdit,
  selectedSlideIndex,
}) => {
  // 2026-12-11 (Jarvis): drag the ⋮⋮ grip to reorder (mouse + touch); ↑/↓ buttons stay
  const reorder = useDragReorder(scheduleItems.length, handleReorderScheduleItem);
  return (
  <section ref={schedRef} className={`${panelVis("schedule")} sim-card min-h-0 flex-col overflow-hidden`} aria-label="Schedule">
    <div className="flex h-11 shrink-0 items-center gap-3 border-b border-line px-3 lg:h-16 lg:border-0 lg:px-5 lg:pt-1">
      <span className="section-title mr-auto">Schedule</span>
      <span className="text-xs text-fg-subtle">
        {scheduleItems.length} {scheduleItems.length === 1 ? "item" : "items"}
      </span>
      <button onClick={() => setLineupsOpen(true)} className="btn btn-ghost btn-sm touch-44 lg:min-h-0 lg:min-w-0" title="Lineups: i-save o buksan ang schedule ng bawat service" data-testid="lineups-button">
        <CalendarDays className="h-3.5 w-3.5" />
        Lineups
      </button>
      <button
        onClick={() => {
          const title = prompt("Enter custom schedule item title:");
          if (title) {
            setScheduleItems((prev) => [
              ...prev,
              {
                id: `sched-${Date.now()}`,
                title: `${prev.length + 1}. ${title}`,
                type: "presentation",
                activeSlideIndex: 0,
                slides: [{ label: "Slide 1", text: title }],
              },
            ]);
          }
        }}
        className="btn btn-ghost btn-sm touch-44 lg:min-h-0 lg:min-w-0"
        title="Add custom item"
      >
        <Plus className="h-3.5 w-3.5" />
        Item
      </button>
    </div>
    {/* in this panel (not the Output panel), so it also shows on phones where only one panel is visible */}
    {songEdit && (
      <SongEditorModal
        mode="edit"
        initial={songEdit.initial}
        scheduleEdit={{ linked: songEdit.linked }}
        onSave={handleSongEditSave}
        onClose={() => setSongEdit(null)}
      />
    )}
    {lineupsOpen && (
      <LineupsModal
        allowed={hasFeature(planFromRoles(auth.roles), "schedule")}
        auth={auth}
        items={scheduleItems}
        isLive={liveState.isLive && !!liveState.activeScheduleItemId}
        onOpen={openLineup}
        onClose={() => setLineupsOpen(false)}
      />
    )}
    {slideEdit && (
      <SlideEditDialog
        title={slideEdit.title}
        initial={slideEdit.initial}
        savesTo={slideEdit.savesTo}
        hasChords={slideEdit.hasChords}
        look={lookFor(slideEdit.itemId)}
        previewText={scheduleItems.find((i) => i.id === slideEdit.itemId)?.slides[slideEdit.slideIdx]?.text}
        onSaveLook={(change) => saveItemLook(slideEdit.itemId, change)}
        onClose={() => setSlideEdit(null)}
        onSave={(block) => {
          saveSlideEdit(slideEdit.itemId, slideEdit.slideIdx, block);
          setSlideEdit(null);
        }}
      />
    )}
    {songEditNotice && (
      <p role="status" className="shrink-0 border-b border-line bg-ok-soft px-3 py-1.5 text-xs text-fg" data-testid="schedule-notice">
        {songEditNotice}
      </p>
    )}

    {/* schedule items */}
    {/* 2026-10-28: taller list + bigger rows (sabi ni Jack: "lakihan / habaan ang schedule") */}
    <div
      ref={schedListRef}
      className={`max-h-[45%] min-h-[9rem] shrink-0 space-y-1 overflow-y-auto border-b border-line p-2 lg:px-4 lg:pb-3 lg:pt-0 ${layout.schedList ? "lg:h-[var(--wtp-sched-list)] lg:max-h-none" : "lg:max-h-[50%]"}`}
      style={layout.schedList ? ({ "--wtp-sched-list": `${layout.schedList}%` } as React.CSSProperties) : undefined}
      data-testid="schedule-list"
    >
      {scheduleItems.map((item, idx) => {
        const isSelected = selectedScheduleIndex === idx;
        const isItemLive = liveState.isLive && liveState.activeScheduleItemId === item.id;
        const TypeIcon = typeIcon(item.type);
        return (
          <div
            key={item.id}
            {...reorder.rowProps(idx)}
            onClick={() => {
              setSelectedScheduleIndex(idx);
              setSelectedSlideIndex(0);
            }}
            onDoubleClick={() => {
              setSelectedScheduleIndex(idx);
              setSelectedSlideIndex(0);
              goLiveAt(item, 0);
            }}
            // 2026-11-16: keyboard — Tab reaches the row (its Edit / Move / Remove then show and are next in Tab order);
            // Enter / Space selects it. preventDefault keeps the global Enter = GO LIVE shortcut out of it.
            tabIndex={0}
            aria-current={isSelected ? "true" : undefined}
            onKeyDown={(e) => {
              if (e.target !== e.currentTarget || (e.key !== "Enter" && e.key !== " ")) return;
              e.preventDefault();
              setSelectedScheduleIndex(idx);
              setSelectedSlideIndex(0);
            }}
            title="Double-click = LIVE (unang slide)"
            className={`group sched-row flex outline-none focus-visible:ring-2 focus-visible:ring-accent min-h-[52px] cursor-pointer select-none items-center gap-3 rounded-lg px-2.5 text-[15px] touch-manipulation transition-colors lg:min-h-12 lg:px-3.5 lg:text-sm ${
              isSelected ? "bg-accent-soft text-fg ring-1 ring-inset ring-accent/40" : "text-fg hover:bg-surface-2"
            }`}
          >
            {/* 2026-12-11: drag grip (also ↑/↓ when focused); the drag starts only here, so click / double-click stay */}
            <button
              type="button"
              {...reorder.gripProps(idx)}
              className="tap-target -ml-1 flex h-8 w-5 shrink-0 cursor-grab items-center justify-center rounded text-fg-subtle opacity-60 outline-none hover:opacity-100 focus-visible:opacity-100 focus-visible:ring-2 focus-visible:ring-accent active:cursor-grabbing"
              title="I-drag para ilipat (o ↑/↓ kapag naka-focus)"
              aria-label={`Ilipat: ${cleanTitle(item.title)} (i-drag, o ↑/↓)`}
              data-testid="schedule-grip"
            >
              <GripVertical className="h-4 w-4" />
            </button>
            <span className={`w-6 shrink-0 font-mono text-xs tabular-nums ${isSelected ? "text-accent-text" : "text-fg-subtle"}`}>{String(idx + 1).padStart(2, "0")}</span>
            <TypeIcon className={`h-4 w-4 shrink-0 lg:hidden ${isSelected ? "text-accent-text" : "text-fg-subtle"}`} />
            <span className={`min-w-0 flex-1 truncate ${isSelected ? "font-semibold" : ""}`}>{cleanTitle(item.title)}</span>
            {isItemLive && (
              <span className="badge badge-live-soft">
                <span className="h-1.5 w-1.5 rounded-full bg-live" />
                LIVE
              </span>
            )}
            {/* 2026-11-16 (Sanctuary): quiet rows like the mockup — on desktop the Edit / Move / Remove buttons
                show on the selected row and on hover (phones: always, there is no hover) */}
            {!isItemLive && !isSelected && (
              <span className="sched-meta shrink-0 text-xs text-fg-subtle">
                {item.slides.length} {item.slides.length === 1 ? "slide" : "slides"}
              </span>
            )}
            <div className={`icon-btn-group ${isSelected ? "" : "sched-actions-quiet"}`}>
              {item.type === "song" && (
                <button
                  onClick={(e) => {
                    e.stopPropagation();
                    openSongEdit(item);
                  }}
                  onDoubleClick={(e) => e.stopPropagation()}
                  className="icon-btn icon-btn-edit"
                  title="Edit lyrics"
                  aria-label={`Edit lyrics: ${cleanTitle(item.title)}`}
                  data-testid="schedule-edit"
                >
                  <Pencil />
                </button>
              )}
              <button
                onClick={(e) => {
                  e.stopPropagation();
                  handleMoveScheduleItem(idx, "up");
                }}
                className="icon-btn icon-btn-move"
                title="Move up"
                aria-label={`Move ${cleanTitle(item.title)} up`}
              >
                <MoveUp />
              </button>
              <button
                onClick={(e) => {
                  e.stopPropagation();
                  handleMoveScheduleItem(idx, "down");
                }}
                className="icon-btn icon-btn-move"
                title="Move down"
                aria-label={`Move ${cleanTitle(item.title)} down`}
              >
                <MoveDown />
              </button>
              <button
                onClick={(e) => {
                  e.stopPropagation();
                  handleDeleteScheduleItem(idx);
                }}
                className="icon-btn icon-btn-danger"
                title="Remove"
                aria-label={`Remove ${cleanTitle(item.title)}`}
              >
                <Trash2 />
              </button>
            </div>
          </div>
        );
      })}
    </div>

    {/* 2026-11-06: drag handle between the schedule list and the slides (desktop) */}
    <div className="relative hidden h-0 lg:block">
      <ResizeHandle
        axis="y"
        label="Taas ng Schedule / Slides"
        valueNow={layout.schedList ?? undefined}
        className="-top-[5px]"
        onStart={startSchedList}
        onMove={moveSchedList}
        onReset={() => setLayout((l) => ({ ...l, schedList: null }))}
        testId="resize-schedule"
      />
    </div>

    {/* slides of the selected item */}
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="flex shrink-0 items-center justify-between gap-2 px-3 pb-1.5 pt-2.5 lg:px-5 lg:pb-2 lg:pt-4">
        <span className="eyebrow truncate tracking-[0.14em]">
          Slides <span className="ml-1 font-mono font-normal tracking-normal">{currentScheduleItem?.slides?.length || 0}</span>
        </span>
        {/* 2026-11-25 (Jarvis): text size of the selected slide only (× the item / global size) */}
        {currentScheduleItem && previewHasText && (
          <div className="ml-auto flex shrink-0 items-center gap-1" role="group" aria-label={`Laki ng text ng slide ${previewIdx + 1}`} data-testid="slide-size">
            {/* 2026-11-25: badge + "Hatiin" sit LEFT of the buttons, so − / + don't move when they appear */}
            {previewFit && (previewFit.overflow || previewFit.ratio < 0.9) && canSplit(currentPreviewSlide!.chords || currentPreviewSlide!.text) && (
              <button onClick={() => quickSplit(currentScheduleItem, previewIdx)} className="btn btn-secondary btn-sm h-7 px-2" title="Hatiin sa 2 slide para lumaki ang text" data-testid="slide-quick-split">
                <Scissors className="h-3.5 w-3.5" /> <span className="hidden sm:inline">Hatiin</span>
              </button>
            )}
            {previewFit?.overflow ? (
              <span className="badge badge-warn" title={fitNote?.text} data-testid="slide-fit">
                <AlertTriangle className="h-3 w-3" /> Hindi kasya
              </span>
            ) : previewFit && previewFit.ratio < 0.98 && styleFor(currentScheduleItem).scale * previewScale > 1 ? (
              // only when a bigger size was asked for and auto-fit holds it back (normal auto-fit = no badge)
              <span className="badge" title={fitNote?.text} data-testid="slide-fit">
                <span className="hidden sm:inline">fit </span>{Math.round(previewFit.ratio * 100)}%
              </span>
            ) : null}
            <span className="hidden text-xs text-fg-subtle sm:inline" title={currentScheduleItem.songId ? "Laki ng text ng slide na ito — naka-save sa kanta (My Songs)" : "Laki ng text ng slide na ito — para sa schedule item na ito"}>
              Slide {previewIdx + 1}
            </span>
            <button
              onClick={() => handleSlideScale(currentScheduleItem.id, previewIdx, previewScale - 0.1)}
              disabled={previewScale <= SCALE_MIN}
              className="btn btn-secondary btn-icon h-7 w-7 touch-44 lg:min-h-0 lg:min-w-0"
              aria-label="Liitan ang text ng slide na ito"
              title="Liitan (slide na ito lang)"
            >
              <Minus className="h-3.5 w-3.5" />
            </button>
            <button
              onClick={() => handleSlideScale(currentScheduleItem.id, previewIdx, 1)}
              className={`btn btn-sm h-7 min-w-14 px-1.5 font-mono tabular-nums ${previewScale !== 1 ? "bg-accent-soft text-accent-text ring-1 ring-accent/60" : "btn-ghost text-fg-muted"}`}
              title={previewScale !== 1 ? "I-click para ibalik sa 100%" : "Laki ng text ng slide na ito"}
              data-testid="slide-size-value"
            >
              {Math.round(previewScale * 100)}%
            </button>
            <button
              onClick={() => handleSlideScale(currentScheduleItem.id, previewIdx, previewScale + 0.1)}
              disabled={previewScale >= SCALE_MAX}
              className="btn btn-secondary btn-icon h-7 w-7 touch-44 lg:min-h-0 lg:min-w-0"
              aria-label="Lakihan ang text ng slide na ito"
              title="Lakihan (slide na ito lang)"
            >
              <Plus className="h-3.5 w-3.5" />
            </button>
            <button
              onClick={() => openSlideEdit(currentScheduleItem, previewIdx)}
              className="btn btn-ghost btn-icon h-7 w-7 touch-44 lg:min-h-0 lg:min-w-0"
              aria-label="I-edit ang slide na ito"
              title="I-edit ang slide (F2)"
              data-testid="slide-edit-open"
            >
              <Pencil className="h-3.5 w-3.5" />
            </button>
          </div>
        )}
        <span className="hidden items-center gap-1 text-xs text-fg-subtle 2xl:flex" title="Click = preview • Double-click = LIVE • ↑/↓ slides • Page Down = Go Live">
          <span className="kbd">↑</span>
          <span className="kbd">↓</span>
          select
          <span className="mx-1 text-line-strong">·</span>
          double-click = live
        </span>
      </div>
      <div className="grid min-h-0 flex-1 auto-rows-min grid-cols-2 gap-2.5 overflow-y-auto px-3 pb-3 pt-1 lg:gap-3.5 lg:px-5 lg:pb-5 lg:pt-1.5">
        {currentScheduleItem?.slides?.map((slide, sIdx) => {
          const isSlideSelected = selectedSlideIndex === sIdx;
          const isSlideLive = liveState.isLive && liveState.activeScheduleItemId === currentScheduleItem.id && liveState.activeSlideIndex === sIdx;
          // 2026-11-25: flag slides whose text is cut off
          const slideOverflow = !!slide.text && !slide.image && fitSlide(slide.text, BASE_TEXT_SCALE, styleFor(currentScheduleItem, sIdx)).overflow;
          return (
            <div
              key={sIdx}
              onClick={() => setSelectedSlideIndex(sIdx)}
              onDoubleClick={() => {
                setSelectedSlideIndex(sIdx);
                goLiveAt(currentScheduleItem, sIdx);
              }}
              title="Double-click = LIVE"
              className="slide-thumb group cursor-pointer select-none touch-manipulation"
            >
              <div
                className={`slide-thumb-frame relative overflow-hidden rounded-md ring-offset-2 ring-offset-surface transition-shadow ${
                  isSlideLive ? "ring-2 ring-live" : isSlideSelected ? "ring-2 ring-accent" : "thumb-idle ring-1 ring-line group-hover:ring-line-strong"
                }`}
              >
                <SlideScreen slide={slide} background={currentScheduleItem.background} textScale={BASE_TEXT_SCALE} textStyle={styleFor(currentScheduleItem)} bgSettings={currentScheduleItem.bgSettings} ariaHidden />
                {/* 2026-11-25: edit this slide (shows on hover / focus; always on touch screens) */}
                {!!slide.text && !slide.image && (
                  <button
                    onClick={(e) => {
                      e.stopPropagation();
                      setSelectedSlideIndex(sIdx);
                      openSlideEdit(currentScheduleItem, sIdx);
                    }}
                    onDoubleClick={(e) => e.stopPropagation()}
                    className="absolute right-1 top-1 grid h-7 w-7 place-items-center rounded-md bg-black/60 text-white opacity-0 transition-opacity hover:bg-black/80 focus-visible:opacity-100 group-hover:opacity-100 [@media(hover:none)]:opacity-100"
                    aria-label={`I-edit ang slide ${sIdx + 1}`}
                    title="I-edit ang slide (F2)"
                    data-testid="thumb-edit"
                  >
                    <Pencil className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>
              <div className="mt-1.5 flex items-center gap-1.5 px-0.5">
                <span className="font-mono text-xs tabular-nums text-fg-subtle">{sIdx + 1}</span>
                <span className={`min-w-0 flex-1 truncate text-xs ${isSlideSelected ? "font-medium text-fg" : "text-fg-muted"}`}>{cleanTitle(slide.label)}</span>
                {slideOverflow && (
                  <span className="badge badge-warn px-1 py-0 leading-4" title="Hindi kasya — may naputol na text" data-testid="thumb-overflow">
                    <AlertTriangle className="h-3 w-3" />
                  </span>
                )}
                {!!slide.sizeScale && (
                  <span className="badge px-1 py-0 font-mono leading-4" title="May sariling laki ng text ang slide na ito" data-testid="thumb-size">
                    {Math.round(slide.sizeScale * 100)}%
                  </span>
                )}
                {isSlideLive && <span className="badge badge-live px-1 py-0 leading-4">LIVE</span>}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  </section>
);
};
