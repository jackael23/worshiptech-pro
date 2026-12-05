// 2026-12-02 (Jarvis): moved verbatim from WorkflowCanvasSimulator.tsx (review #10, Phase 1: JSX only).
// No behavior change: state and handlers stay in the Simulator and come in as props.
import React from "react";
import { Plus, Search } from "lucide-react";
import { MediaTabType, SongItem, ScheduleItem, BackgroundSettings } from "../../types";
import { SongLibrary } from "../SongLibrary";
import { BibleLibrary, Passage } from "../BibleLibrary";
import { PresentationLibrary } from "../PresentationLibrary";
import type { StoredPresentation } from "../../lib/presentationStore";
import { MediaLibrary } from "../MediaLibrary";
import { ItemBg } from "../../lib/presentationThemes";

export interface LibraryPanelProps {
  libRef: React.RefObject<HTMLElement>;
  panelVis: (p: "library" | "schedule" | "live") => string;
  setActiveMediaTab: React.Dispatch<React.SetStateAction<MediaTabType>>;
  setNewSongTick: React.Dispatch<React.SetStateAction<number>>;
  libraryTabs: { id: MediaTabType; label: string; icon: React.ElementType; title?: string; }[];
  activeMediaTab: MediaTabType;
  searchQuery: string;
  setSearchQuery: React.Dispatch<React.SetStateAction<string>>;
  handleAddSongToSchedule: (song: SongItem) => ScheduleItem;
  handleLiveSong: (song: SongItem) => void;
  newSongTick: number;
  libFooterEl: HTMLDivElement;
  handleAddPassage: (p: Passage) => ScheduleItem;
  handleLivePassage: (p: Passage) => void;
  handleAddPresentation: (p: StoredPresentation) => ScheduleItem;
  handleLivePresentation: (p: StoredPresentation) => void;
  currentScheduleItem: ScheduleItem;
  scheduleItems: ScheduleItem[];
  scheduleBg: ItemBg & { id: string; };
  handleAllBackgroundCss: (css: string | null, mediaId?: string) => void;
  handleItemBackground: (itemId: string, css: string | null, mediaId?: string) => void;
  handleAllBgSettings: (next: BackgroundSettings) => void;
  handleItemBgSettings: (itemId: string, next: BackgroundSettings) => void;
  setLibFooterEl: React.Dispatch<React.SetStateAction<HTMLDivElement>>;
}

export const LibraryPanel: React.FC<LibraryPanelProps> = ({
  libRef,
  panelVis,
  setActiveMediaTab,
  setNewSongTick,
  libraryTabs,
  activeMediaTab,
  searchQuery,
  setSearchQuery,
  handleAddSongToSchedule,
  handleLiveSong,
  newSongTick,
  libFooterEl,
  handleAddPassage,
  handleLivePassage,
  handleAddPresentation,
  handleLivePresentation,
  currentScheduleItem,
  scheduleItems,
  scheduleBg,
  handleAllBackgroundCss,
  handleItemBackground,
  handleAllBgSettings,
  handleItemBgSettings,
  setLibFooterEl,
}) => (
  <section ref={libRef} className={`${panelVis("library")} sim-card min-h-0 flex-col overflow-hidden`} aria-label="Library">
    <div className="space-y-2.5 border-b border-line p-3 lg:space-y-3.5 lg:border-0 lg:px-5 lg:pb-2 lg:pt-5">
      {/* 2026-11-16 (Sanctuary): "+ New song" in the card header like the mockup.
          2026-11-17 (Jarvis): the small "Ask in Chat" icon beside it was removed (Jack: no more AI chat). */}
      <div className="hidden items-center gap-2 lg:flex">
        <span className="section-title mr-auto">Library</span>
        <button
          onClick={() => {
            setActiveMediaTab("songs");
            setNewSongTick(Date.now());
          }}
          className="btn btn-primary h-8"
          data-testid="new-song"
        >
          <Plus className="h-3.5 w-3.5" />
          New song
        </button>
      </div>
      <div className="seg lib-tabs grid w-full grid-cols-4" role="tablist" aria-label="Library">
        {libraryTabs.map(({ id, label, icon: Icon, title }) => (
          <button key={id} role="tab" aria-selected={activeMediaTab === id} onClick={() => setActiveMediaTab(id)} title={title} className="seg-item w-full px-1">
            <Icon className="h-3.5 w-3.5 shrink-0 lg:hidden" />
            <span>{label}</span>
          </button>
        ))}
      </div>
      <div className="relative">
        <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-fg-subtle" />
        <input
          type="text"
          value={searchQuery}
          onChange={(e) => setSearchQuery(e.target.value)}
          placeholder={
            activeMediaTab === "songs"
              ? "Search song title (e.g. Amazing Grace)..."
              : activeMediaTab === "scriptures"
              ? "Reference o salita (hal. Juan 3:16, Awit 23)..."
              : activeMediaTab === "presentations"
              ? "Hanapin ang presentation o salita sa slide..."
              : "Hanapin ang larawan o background…"
          }
          className="input h-8 pl-8 text-xs lg:h-10 lg:pl-9 lg:text-sm"
        />
      </div>
    </div>

    <div className="lib-list min-h-0 flex-1 space-y-2 overflow-y-auto p-3 lg:px-5 lg:pb-3">
      {/* Songs — samples, My Songs, reference (2026-10-20) */}
      {activeMediaTab === "songs" && <SongLibrary searchQuery={searchQuery} onAddToSchedule={handleAddSongToSchedule} onLiveSong={handleLiveSong} newSongTick={newSongTick} footerSlot={libFooterEl} />}

      {/* Scripture — samples + imported full Bibles (2026-10-20) */}
      {activeMediaTab === "scriptures" && <BibleLibrary searchQuery={searchQuery} onAddPassage={handleAddPassage} onLivePassage={handleLivePassage} />}

      {/* PowerPoint decks (2026-10-28) */}
      {activeMediaTab === "presentations" && (
        <PresentationLibrary searchQuery={searchQuery} onAddToSchedule={handleAddPresentation} onLivePresentation={handleLivePresentation} />
      )}

      {/* Backgrounds */}
      {/* Media — uploaded background pictures + built-in offline backgrounds (2026-10-29) */}
      {activeMediaTab === "media" && (
        <MediaLibrary
          searchQuery={searchQuery}
          item={currentScheduleItem}
          itemCount={scheduleItems.length}
          allBg={scheduleBg}
          onApply={(css, mediaId, scope) => (scope === "all" ? handleAllBackgroundCss(css, mediaId) : currentScheduleItem && handleItemBackground(currentScheduleItem.id, css, mediaId))}
          onSettings={(next, scope) => (scope === "all" ? handleAllBgSettings(next) : currentScheduleItem && handleItemBgSettings(currentScheduleItem.id, next))}
        />
      )}
    </div>
    <div ref={setLibFooterEl} className="hidden shrink-0 px-5 pb-4 pt-1 empty:hidden lg:block" data-testid="library-footer" />
  </section>
);
