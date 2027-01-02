import React, { useState, useEffect, useRef, useMemo } from "react";
import {
  FileMusic,
  BookOpen,
  Image as ImageIcon,
  Tv,
  Radio,
  Play,
  AlertTriangle,
  Sliders,
  Send,
  Layers,
  MonitorUp,
  Presentation as PresentationIcon,
  Smartphone,
  Type as TypeIcon,
  SwatchBook,
  Settings2,
  X,
} from "lucide-react";
import {
  MediaTabType,
  SongItem,
  ScheduleItem,
  LiveState,
  EasyWorshipVersion,
  TextStyle,
  BackgroundSettings,
  SlideContent,
} from "../types";
import { INITIAL_SCHEDULE, SAMPLE_SONGS, SAMPLE_BACKGROUNDS } from "../data/easyworshipData";
import { getCachedSchedule, loadSchedule, saveSchedule, loadSelectedIndex, saveSelectedIndex, loadScheduleBg, saveScheduleBg } from "../lib/scheduleStore";
import { Passage } from "./BibleLibrary";
import { SlideScreen } from "./SlideScreen";
import { LiveMainScreen } from "./LiveScreen";
import { StageView, loadStagePrefs, STAGE_PREFS_KEY, StagePrefs } from "./StageScreen";
import { openOutputWindow, closeOutputWindows, listScreens, ScreenChoice, OutputKind } from "../lib/liveChannel";
import type { StoredPresentation } from "../lib/presentationStore";
import { useRemoteHost, scheduleForRemote, remoteSlideText, tinyPicture, backgroundIdOf, RemoteCmd, RemoteBackground } from "../lib/remoteLink";
import type { SlideLook, SlideLookChange } from "./SlideEditDialog";
import { useAuth } from "../lib/auth";
import { hasFeature, planFromRoles } from "../lib/entitlements";
import { loadTextStyle, saveTextStyle, resolveTextStyle, sameStyle, keepSlideSizes } from "../lib/textStyle";
import { BASE_TEXT_SCALE, clampSlideScale, fitSlide, uniformRatio, useFontsVersion } from "../lib/textFit";
import { canSplit, countPieces, editedSlides, replaceSlideInLyrics, slideRawText, splitInHalf } from "../lib/slideEdit";
import { DEFAULT_BG_SETTINGS } from "./MediaLibrary";
import { ThemeScope } from "./ThemePicker";
import { ItemBg, PresentationTheme, ThemeStore, findTheme, loadThemeStore, resolveThemeBg, saveThemeStore, themeFromItem } from "../lib/presentationThemes";
import { isVideoId, listMedia, watchMedia, addImageFile, addVideoFile, MEDIA_LIMITS } from "../lib/mediaStore";
import { useLogoFrame, withLogo } from "../lib/logoStore";
import { LogoSettingsModal } from "./LogoSettingsModal";
import { usePanelLayout, dragColumns, toShares, gridColumns, dragSchedList } from "../lib/panelLayout";
import { ResizeHandle } from "./ResizeHandle";
import { loadSongsFromDb, reloadSongs, saveSongsDiff, watchSongs } from "../lib/songsDb";
import type { StoredSong, SongDraft } from "../lib/mySongsStore";
import { toSongItem, USER_SONG_BACKGROUND, slideSizeKey, sanitizeSong, MY_SONGS_LIMITS } from "../lib/mySongsStore";
import { resolveSongBackground } from "../lib/songBackground";
import { listBibles, getBible, watchBibles, type WtpBible, type BibleMeta } from "../lib/bibleStore";
import { lookupVerses, passageFor } from "../lib/bibleLookup";
import type { RemoteLibrary } from "../lib/remoteLink";
import { STAGE_MSG_MAX } from "../lib/stagePresets";
import { LibraryPanel } from "./sim/LibraryPanel";
import { SchedulePanel } from "./sim/SchedulePanel";
import { OutputTools } from "./sim/OutputTools";
import { StageBar } from "./sim/StageBar";
import { moveItem } from "../lib/dragReorder";
import { syncScheduleWithSongs, songSlides, retitle, slidesToLyrics, SONG_ID_RE, songBgSig } from "../lib/scheduleSync";

/** 2026-11-05: video background of an item ("vid-…"), unless the slide has its own (PowerPoint) background. */
const videoOf = (item: ScheduleItem | undefined, slide?: SlideContent) =>
  item && !slide?.background && item.background && isVideoId(item.bgMediaId) ? item.bgMediaId : undefined;


// 2026-11-15 (Mira): Stage announcement — blink switch key. Quick picks + max length (same as the phone / server)
// are in lib/stagePresets.ts since 2026-12-02 (review #10).
const STAGE_BLINK_KEY = "wtp.stageMsgBlink.v1";

interface WorkflowCanvasSimulatorProps {
  version: EasyWorshipVersion;
  liveState: LiveState;
  setLiveState: React.Dispatch<React.SetStateAction<LiveState>>;
  /** 2026-11-17: no longer used here (the "Ask in Chat" button was removed); kept so App.tsx stays as it is. */
  onAskAssistant?: (query: string) => void;
  /** 2026-10-28: number of projector output windows connected (?output=main). */
  outputCount?: number;
  /** 2026-11-08: number of Stage screens connected (?output=stage). */
  stageCount?: number;
}

export const WorkflowCanvasSimulator: React.FC<WorkflowCanvasSimulatorProps> = ({
  version,
  liveState,
  setLiveState,
  outputCount = 0,
  stageCount = 0,
}) => {
  // Simulator Local States
  const [activeMediaTab, setActiveMediaTab] = useState<MediaTabType>("songs");
  const [searchQuery, setSearchQuery] = useState("");
  // 2026-11-03c (Jarvis): the schedule is kept (browser database) until the user changes/removes items.
  // The sample schedule shows only on the very first run. See lib/scheduleStore.ts.
  const [scheduleItems, setScheduleItems] = useState<ScheduleItem[]>(() => getCachedSchedule() ?? INITIAL_SCHEDULE);
  const [selectedScheduleIndex, setSelectedScheduleIndex] = useState<number>(() => {
    const cached = getCachedSchedule();
    return cached ? Math.min(loadSelectedIndex(), cached.length - 1) : 0;
  });
  const scheduleLoaded = useRef(getCachedSchedule() !== null);
  useEffect(() => {
    if (scheduleLoaded.current) return;
    let alive = true;
    loadSchedule().then((saved) => {
      if (!alive) return;
      if (saved && saved.length > 0) {
        scheduleRef.current = saved;
        setScheduleItems(saved);
        setSelectedScheduleIndex(Math.min(loadSelectedIndex(), saved.length - 1));
        setSelectedSlideIndex(0);
        // The app opens with a demo slide "on air" (sample schedule). If that item isn't in the
        // saved schedule, show Standby instead of a slide that isn't there.
        setLiveState((prev) =>
          prev.activeScheduleItemId && !saved.some((i) => i.id === prev.activeScheduleItemId)
            ? { ...prev, isLive: false, activeScheduleItemId: null, currentSlideText: "", currentSlideLabel: "", nextSlideText: undefined }
            : prev,
        );
      }
      scheduleLoaded.current = true;
      // 2026-11-07: songs edited while the Simulator was closed (e.g. CouchDB sync) → catch up now
      if (songsRef.current) applySongs(songsRef.current);
    });
    return () => {
      alive = false;
    };
  }, []);
  useEffect(() => {
    // don't overwrite the saved schedule with the sample before it has been read
    if (scheduleLoaded.current) saveSchedule(scheduleItems);
  }, [scheduleItems]);
  useEffect(() => {
    if (scheduleLoaded.current) saveSelectedIndex(selectedScheduleIndex);
  }, [selectedScheduleIndex]);
  const [selectedSlideIndex, setSelectedSlideIndex] = useState<number>(0);
  // 2026-11-16: saved lineups (Schedule → Lineups; paid — lib/lineupStore.ts)
  const [lineupsOpen, setLineupsOpen] = useState(false);
  /** A saved lineup replaces the working Schedule (same steps as reading the saved schedule at start). */
  const openLineup = (items: ScheduleItem[]) => {
    scheduleRef.current = items;
    setScheduleItems(items);
    setSelectedScheduleIndex(0);
    setSelectedSlideIndex(0);
    // What is on the projector stays only if that item is in the opened lineup; else Standby.
    setLiveState((prev) =>
      prev.activeScheduleItemId && !items.some((i) => i.id === prev.activeScheduleItemId)
        ? { ...prev, isLive: false, activeScheduleItemId: null, currentSlideText: "", currentSlideLabel: "", nextSlideText: undefined }
        : prev,
    );
    // songs edited since the lineup was saved → the lineup's song items catch up
    if (songsRef.current) applySongs(songsRef.current);
  };

  // ---------- 2026-11-07 (Jarvis): song items follow their My Song (lib/scheduleSync.ts) ----------
  // Latest schedule for async callbacks (song DB changes arrive outside React's render).
  const scheduleRef = useRef<ScheduleItem[]>(scheduleItems);
  scheduleRef.current = scheduleItems;
  /** 2026-11-14: latest default-theme background, for song edits that arrive outside React's render. */
  const defaultThemeBgRef = useRef<ItemBg | null>(null);
  /** My Songs as last read from the songs database (null = not read yet / database unavailable). */
  const songsRef = useRef<StoredSong[] | null>(null);
  /** The slide on air follows an edit of its song (same slide number; last slide if it got shorter). */
  const refreshLiveText = (items: ScheduleItem[]) => {
    setLiveState((prev) => {
      const onAir = items.find((i) => i.id === prev.activeScheduleItemId);
      if (!onAir || onAir.slides.length === 0) return prev;
      const idx = Math.min(prev.activeSlideIndex, onAir.slides.length - 1);
      const slide = onAir.slides[idx];
      const nextSlideText = onAir.slides[idx + 1]?.text || onAir.slides[idx + 1]?.label || "";
      // 2026-11-08: chords + key follow the edit too (Stage screen)
      const chords = slide.chords;
      const nextChords = onAir.slides[idx + 1]?.chords;
      if (
        idx === prev.activeSlideIndex &&
        slide.label === prev.currentSlideLabel &&
        slide.text === prev.currentSlideText &&
        nextSlideText === (prev.nextSlideText ?? "") &&
        chords === prev.currentSlideChords &&
        nextChords === prev.nextSlideChords &&
        onAir.songKey === prev.songKey
      )
        return prev;
      return { ...prev, activeSlideIndex: idx, currentSlideLabel: slide.label, currentSlideText: slide.text, nextSlideText, currentSlideChords: chords, nextSlideChords: nextChords, songKey: onAir.songKey };
    });
  };
  /** Puts a changed schedule on screen + saves it + updates the live slide. */
  const commitSchedule = (items: ScheduleItem[]) => {
    scheduleRef.current = items;
    setScheduleItems(items);
    refreshLiveText(items);
  };
  // 2026-11-08: bumps when My Songs change (the phone's Library list follows)
  const [songsTick, setSongsTick] = useState(0);
  const applySongs = (songs: StoredSong[]) => {
    songsRef.current = songs;
    setSongsTick((n) => n + 1);
    if (!scheduleLoaded.current) return; // the saved schedule isn't read yet — done after it loads
    const r = syncScheduleWithSongs(scheduleRef.current, songs);
    if (r.changed) commitSchedule(r.items);
    if (r.bgPending.length) void applySongBackgrounds(r.bgPending, songs);
  };
  /**
   * 2026-11-14: the song's background was changed in My Songs → the schedule item (and the live
   * screen) take the new one. No background on the song any more → the default theme's, or the
   * plain My Songs gradient. A picture / video that isn't in this browser leaves the item as it is.
   */
  const applySongBackgrounds = async (itemIds: string[], songs: StoredSong[]) => {
    const updates = new Map<string, Partial<ScheduleItem>>();
    for (const id of itemIds) {
      const item = scheduleRef.current.find((i) => i.id === id);
      const song = item?.songId ? songs.find((s) => s.id === item.songId) : undefined;
      if (!item || !song) continue;
      const sig = songBgSig(song);
      if (!song.bgId) {
        const d = defaultThemeBgRef.current;
        updates.set(id, d ? { ...bgFields(d), songBg: sig } : { background: USER_SONG_BACKGROUND, bgMediaId: undefined, bgSettings: undefined, songBg: sig });
        continue;
      }
      const r = await resolveSongBackground(song.bgId);
      updates.set(id, r.css ? { background: r.css, bgMediaId: r.mediaId, bgSettings: song.bgSettings, songBg: sig } : { songBg: sig });
    }
    if (updates.size === 0) return;
    // the schedule may have changed while the pictures were loading: apply to the latest one
    const items = scheduleRef.current.map((i) => (updates.has(i.id) ? { ...i, ...updates.get(i.id) } : i));
    commitSchedule(items);
    refreshLiveBackground(items);
  };
  useEffect(() => {
    let alive = true;
    loadSongsFromDb()
      .then(({ songs, available }) => {
        // database blocked (private mode): don't unlink anything based on an empty list
        if (alive && available) applySongs(songs);
      })
      .catch(() => undefined);
    // Song editor, Bulk Add, Import, delete, or CouchDB sync from another device → follow it.
    const stop = watchSongs(() => {
      reloadSongs()
        .then((songs) => alive && applySongs(songs))
        .catch(() => undefined);
    });
    return () => {
      alive = false;
      stop();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  // keep the selected slide inside the item when an edit made it shorter
  const selectedItemSlides = scheduleItems[selectedScheduleIndex]?.slides.length ?? 0;
  useEffect(() => {
    if (selectedItemSlides > 0) setSelectedSlideIndex((i) => Math.min(i, selectedItemSlides - 1));
  }, [selectedItemSlides]);

  // Edit lyrics from the Schedule (✏️ on a song item)
  const [songEdit, setSongEdit] = useState<{ itemId: string; linked: boolean; initial: Partial<SongDraft> } | null>(null);
  const [songEditNotice, setSongEditNotice] = useState<string | null>(null);
  useEffect(() => {
    if (!songEditNotice) return;
    const t = setTimeout(() => setSongEditNotice(null), 5000);
    return () => clearTimeout(t);
  }, [songEditNotice]);
  const openSongEdit = (item: ScheduleItem) => {
    const song = item.songId ? songsRef.current?.find((s) => s.id === item.songId) : undefined;
    setSongEdit(
      song
        ? { itemId: item.id, linked: true, initial: song }
        : { itemId: item.id, linked: false, initial: { title: item.title.replace(/^\d+\.\s*/, ""), lyrics: slidesToLyrics(item.slides) } },
    );
  };
  const handleSongEditSave = (draft: SongDraft, opts?: { scheduleOnly: boolean }) => {
    const edit = songEdit;
    setSongEdit(null);
    if (!edit) return;
    const item = scheduleRef.current.find((i) => i.id === edit.itemId);
    if (!item) return;
    const songId = item.songId;
    const prevSongs = songsRef.current;
    if (edit.linked && !opts?.scheduleOnly && songId && prevSongs?.some((s) => s.id === songId)) {
      // Update the My Song → every copy in the schedule + the live screen follow right away.
      const now = new Date().toISOString();
      const next = prevSongs.map((s) => (s.id === songId ? { ...s, ...draft, updatedAt: now } : s));
      applySongs(next);
      saveSongsDiff(prevSongs, next)
        .then((ok) => setSongEditNotice(ok ? `Updated "${draft.title}" in My Songs and in the schedule.` : "The change is in the schedule, but it was not saved to My Songs. Please try again."))
        .catch(() => setSongEditNotice("The change is in the schedule, but it was not saved to My Songs. Please try again."));
      return;
    }
    // This schedule only: change the item and stop following the song.
    const slides = songSlides(draft.lyrics);
    if (slides.length === 0) return;
    const items = scheduleRef.current.map((i) => {
      if (i.id !== item.id) return i;
      const { songId: _unlink, songBg: _bg, ...rest } = i;
      // 2026-11-14: songUnlinked = never linked back to the My Song automatically (scheduleSync)
      return { ...rest, title: retitle(i.title, draft.title), slides: keepSlideSizes(i.slides, slides), activeSlideIndex: Math.min(i.activeSlideIndex, slides.length - 1), songUnlinked: true } as ScheduleItem;
    });
    commitSchedule(items);
    setSongEditNotice(`Changed "${draft.title}" for this schedule only.`);
  };
  const [previewOutputMode, setPreviewOutputMode] = useState<"main" | "foldback" | "ndi">("main");
  const [customAlertInput, setCustomAlertInput] = useState("Nursery: Parent #104 please come to Nursery");
  // 2026-11-16: "+ New song" in the Library card header → opens the editor inside SongLibrary
  const [newSongTick, setNewSongTick] = useState(0);
  // 2026-11-16 (b): bottom strip of the Library card — SongLibrary draws its Import / Bulk Add / … links here on desktop
  const [libFooterEl, setLibFooterEl] = useState<HTMLDivElement | null>(null);
  const [simulatedTime, setSimulatedTime] = useState("");
  // 2026-11-15 (Mira): Stage announcement (musicians only) — draft text, blink switch (remembered),
  // and the Stage window's transpose / size / chords (same browser storage) for the "Stage monitor" preview
  const [stageMsgInput, setStageMsgInput] = useState("");
  const [stageMsgBlink, setStageMsgBlink] = useState(() => {
    try {
      return localStorage.getItem(STAGE_BLINK_KEY) !== "0";
    } catch {
      return true;
    }
  });
  const [stagePrefs, setStagePrefs] = useState<StagePrefs>(loadStagePrefs);
  useEffect(() => {
    const onStorage = (e: StorageEvent) => {
      if (e.key === STAGE_PREFS_KEY) setStagePrefs(loadStagePrefs());
    };
    window.addEventListener("storage", onStorage);
    return () => window.removeEventListener("storage", onStorage);
  }, []);
  // 2026-10-20 (Jarvis): on phones/tablets (< lg) show one panel at a time instead of 3 squeezed panels.
  // 2026-10-28 (Jarvis): projector output window
  const [outputNotice, setOutputNotice] = useState<{ text: string; tone: "ok" | "warn" } | null>(null);
  // 2026-11-08 (Mira): + Stage screen (musicians, with chords) and picking the screen for each window
  const handleOpenOutput = async (secondScreen: boolean, kind: OutputKind = "main", pickKey?: string) => {
    const r = await openOutputWindow(secondScreen, kind, pickKey);
    if (kind === "stage") {
      const stageMsg: Record<typeof r, { text: string; tone: "ok" | "warn" }> = {
        opened: { text: "The Stage screen is open. Drag it to the musicians' TV, then click it or press Enter for fullscreen.", tone: "ok" },
        "second-screen": { text: "The Stage screen is on the chosen screen. If it is not fullscreen yet, click it or press Enter.", tone: "ok" },
        fullscreen: { text: "The Stage screen is fullscreen.", tone: "ok" },
        "no-second-screen": { text: "No other screen was found, so the Stage screen opened here. Connect the TV and try again.", tone: "warn" },
        denied: { text: "'Window management' was not allowed, so it opened here. Drag it to the TV, then click it or press Enter for fullscreen.", tone: "warn" },
        blocked: { text: "The browser blocked the new window. Press the button again (or allow pop-ups for this site).", tone: "warn" },
      };
      setOutputNotice(stageMsg[r]);
      return;
    }
    const msg: Record<typeof r, { text: string; tone: "ok" | "warn" }> = {
      opened: { text: "The output window is open. Drag it to the projector, then click it or press Enter for fullscreen.", tone: "ok" },
      "second-screen": { text: "The output is on the second screen. If it is not fullscreen yet, press Enter, or press Open output window again.", tone: "ok" },
      fullscreen: { text: "The output is fullscreen on the second screen.", tone: "ok" },
      "no-second-screen": { text: "No second screen was found, so it opened on this screen. Connect the projector and try again.", tone: "warn" },
      denied: { text: "'Window management' was not allowed, so it opened here. Drag it to the projector, then click it or press Enter for fullscreen.", tone: "warn" },
      blocked: { text: "The browser blocked the new window. Press the button again (or allow pop-ups for this site).", tone: "warn" },
    };
    setOutputNotice(msg[r]);
  };
  // 2027-01-02 (Mira, hiling ni Jack): close the projector window from the laptop and go to Standby, so ON AIR
  // does not stay on with nothing showing. If a Stage screen is open, stay live: the musicians still see the slide.
  const handleCloseOutput = () => {
    closeOutputWindows("main");
    if (stageCount > 0) {
      setOutputNotice({ text: "The output window was closed. Still ON AIR because the Stage screen is open.", tone: "ok" });
      return;
    }
    setLiveState((prev) => (prev.isLive ? { ...prev, isLive: false, activeScheduleItemId: null, currentSlideText: "", currentSlideLabel: "", nextSlideText: undefined } : prev));
    setOutputNotice({ text: "The output window was closed and the live slide is off. Press Open output window, then GO LIVE, to show it again.", tone: "ok" });
  };
  useEffect(() => {
    if (!outputNotice) return;
    const t = setTimeout(() => setOutputNotice(null), 8000);
    return () => clearTimeout(t);
  }, [outputNotice]);
  // 2026-11-08: screens of this computer, for "Piliin ang screen" (null = list not opened)
  const [screens, setScreens] = useState<ScreenChoice[] | null>(null);
  const handleListScreens = async () => {
    const r = await listScreens();
    if (r === "denied") setOutputNotice({ text: "The 'window management' permission is needed to see the screens. Allow it in the address bar, then try again.", tone: "warn" });
    else if (r === "unsupported") setOutputNotice({ text: "Only Chrome or Edge can choose a screen. Drag the window to the right screen instead.", tone: "warn" });
    else setScreens(r);
  };

  const [mobilePanel, setMobilePanel] = useState<"library" | "schedule" | "live">("library");
  const panelVis = (p: "library" | "schedule" | "live") => (mobilePanel === p ? "flex" : "hidden") + " lg:flex";

  // 2026-11-06: desktop panels can be resized by dragging their borders (lib/panelLayout.ts)
  const { layout, setLayout } = usePanelLayout();
  const gridRef = useRef<HTMLDivElement | null>(null);
  const libRef = useRef<HTMLElement | null>(null);
  const schedRef = useRef<HTMLElement | null>(null);
  const outRef = useRef<HTMLElement | null>(null);
  const schedListRef = useRef<HTMLDivElement | null>(null);
  const dragFrom = useRef<{ widths?: [number, number, number]; list?: number; column?: number }>({});
  const [edges, setEdges] = useState<[number, number] | null>(null);
  useEffect(() => {
    const grid = gridRef.current;
    if (!grid || typeof ResizeObserver === "undefined") return;
    const measure = () => {
      const g = grid.getBoundingClientRect();
      const a = libRef.current?.getBoundingClientRect();
      const b = schedRef.current?.getBoundingClientRect();
      const c = outRef.current?.getBoundingClientRect();
      // 2026-11-15: cards have a gap between them now → the handle sits in the middle of the gap
      if (a && b && c && a.width && b.width) setEdges([(a.right + b.left) / 2 - g.left, (b.right + c.left) / 2 - g.left]);
    };
    const ro = new ResizeObserver(measure);
    [grid, libRef.current, schedRef.current, outRef.current].forEach((el) => el && ro.observe(el));
    measure();
    return () => ro.disconnect();
  }, []);
  const startColumns = () => {
    const w = (el: HTMLElement | null) => el?.getBoundingClientRect().width || 0;
    dragFrom.current = { widths: [w(libRef.current), w(schedRef.current), w(outRef.current)] };
  };
  const moveColumns = (edge: 0 | 1, dx: number) => {
    const from = dragFrom.current.widths;
    if (from) setLayout((l) => ({ ...l, cols: toShares(dragColumns(from, edge, dx)) }));
  };
  const startSchedList = () => {
    dragFrom.current = {
      list: schedListRef.current?.getBoundingClientRect().height || 0,
      column: schedRef.current?.getBoundingClientRect().height || 0,
    };
  };
  const moveSchedList = (dy: number) => {
    const { list, column } = dragFrom.current;
    if (list !== undefined && column) setLayout((l) => ({ ...l, schedList: dragSchedList(list, column, dy) }));
  };

  useEffect(() => {
    const updateTime = () => {
      const now = new Date();
      setSimulatedTime(now.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", second: "2-digit" }));
    };
    updateTime();
    const interval = setInterval(updateTime, 1000);
    return () => clearInterval(interval);
  }, []);


  // Selected schedule item & slide
  const currentScheduleItem = scheduleItems[selectedScheduleIndex] || scheduleItems[0];
  const currentPreviewSlide = currentScheduleItem?.slides?.[selectedSlideIndex] || currentScheduleItem?.slides?.[0];

  // 2026-10-29 (Jarvis): text style — global (saved in this browser) + optional per schedule item.
  const [globalStyle, setGlobalStyle] = useState<TextStyle>(loadTextStyle);
  const [styleTarget, setStyleTarget] = useState<"global" | "item">("global");
  /**
   * 2026-11-25 (Jarvis): + "same size on every slide" (uniformRatio of the item) and, when a slide
   * number is given, that slide's own size (slideScale) — so the Live / projector / phone get it.
   */
  const resolveFor = (global: TextStyle, item: ScheduleItem | undefined, slideIdx?: number, ratios?: Map<string, number>) => {
    let st = resolveTextStyle(global, item?.textStyle);
    if (st.uniformSize && item) st = { ...st, uniformRatio: ratios?.get(item.id) ?? uniformRatio(item.slides, st) };
    const own = slideIdx !== undefined ? item?.slides[slideIdx]?.sizeScale : undefined;
    if (own) st = { ...st, slideScale: own };
    return st;
  };
  const fontsVersion = useFontsVersion();
  const uniformRatios = useMemo(() => {
    const m = new Map<string, number>();
    for (const item of scheduleItems) {
      const st = resolveTextStyle(globalStyle, item.textStyle);
      if (st.uniformSize) m.set(item.id, uniformRatio(item.slides, st));
    }
    return m;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [scheduleItems, globalStyle, fontsVersion]);
  const styleFor = (item?: ScheduleItem, slideIdx?: number) => resolveFor(globalStyle, item, slideIdx, uniformRatios);
  // 2026-11-25: auto-fit status of the selected slide (Slides header + Text style panel)
  const previewIdx = currentScheduleItem?.slides?.[selectedSlideIndex] ? selectedSlideIndex : 0;
  const previewHasText = !!currentPreviewSlide?.text && !currentPreviewSlide?.image;
  const previewFit = previewHasText ? fitSlide(currentPreviewSlide!.text, BASE_TEXT_SCALE, styleFor(currentScheduleItem, previewIdx)) : null;
  const previewScale = currentPreviewSlide?.sizeScale ?? 1;
  const fitNote = !previewFit
    ? null
    : previewFit.overflow
      ? { text: `Slide ${previewIdx + 1}: does not fit even at the smallest size — some text is cut off. Split the slide or shorten the text.`, warn: true }
      : previewFit.ratio < 0.98
        ? { text: `Slide ${previewIdx + 1}: auto-fit shrank it to ${Math.round(previewFit.ratio * 100)}% — a bigger Size will not make it larger.` }
        : null;
  /** Re-applies the style to the slide on air (only when it actually changes). */
  const refreshLiveStyle = (global: TextStyle, items: ScheduleItem[], onlyIfSet = false) => {
    setLiveState((prev) => {
      // the untouched start-up state is never pushed over what a projector shows (App.tsx)
      if (onlyIfSet && !prev.textStyle) return prev;
      const onAir = items.find((i) => i.id === prev.activeScheduleItemId);
      const ts = resolveFor(global, onAir, onAir ? prev.activeSlideIndex : undefined);
      return sameStyle(prev.textStyle, ts) ? prev : { ...prev, textStyle: ts };
    });
  };
  // 2026-11-25: whatever changed the slide on air (phone, song edit, ↑/↓, font loaded) — its own size follows
  useEffect(() => {
    refreshLiveStyle(globalStyle, scheduleItems, true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [scheduleItems, globalStyle, liveState.activeScheduleItemId, liveState.activeSlideIndex, fontsVersion]);
  const handleGlobalStyle = (next: TextStyle) => {
    setGlobalStyle(next);
    saveTextStyle(next);
    refreshLiveStyle(next, scheduleItems);
  };
  // 2026-10-29 (Jarvis): background picture + dim/fit/blur of an item — on air right away if it is live.
  const refreshLiveBackground = (items: ScheduleItem[]) => {
    setLiveState((prev) => {
      const onAir = items.find((i) => i.id === prev.activeScheduleItemId);
      if (!onAir) return prev;
      const slide = onAir.slides[prev.activeSlideIndex];
      const bg = slide?.background || onAir.background || "linear-gradient(135deg, #1e3a8a 0%, #0f172a 100%)";
      const video = videoOf(onAir, slide);
      if (bg === prev.backgroundMediaUrl && video === prev.backgroundVideoId && JSON.stringify(onAir.bgSettings ?? null) === JSON.stringify(prev.backgroundSettings ?? null)) return prev;
      return { ...prev, backgroundMediaUrl: bg, backgroundVideoId: video, backgroundSettings: onAir.bgSettings };
    });
  };
  const handleItemBackground = (itemId: string, css: string | null, mediaId?: string) => {
    // 2026-11-05: bgMediaId = which upload (a "vid-…" id makes it a video background)
    const items = scheduleItems.map((i) => (i.id === itemId ? { ...i, background: css || undefined, bgMediaId: (css && mediaId) || undefined } : i));
    setScheduleItems(items);
    refreshLiveBackground(items);
  };
  const handleItemBgSettings = (itemId: string, next: BackgroundSettings) => {
    const items = scheduleItems.map((i) => (i.id === itemId ? { ...i, bgSettings: next } : i));
    setScheduleItems(items);
    refreshLiveBackground(items);
  };
  // 2026-11-17 (Jarvis): "Buong schedule" background (Media tab + phone remote) — every item gets it
  // now, and items added later too (see newItemBg). PowerPoint slides keep their own picture
  // (slide.background wins). null = remove the background from every item.
  const handleAllBackground = (bg: ItemBg | null, id: string | null) => {
    const items = scheduleRef.current.map((i) => (bg ? { ...i, ...bgFields(bg) } : { ...i, background: undefined, bgMediaId: undefined }));
    setScheduleItems(items);
    refreshLiveBackground(items);
    const next = bg && id ? { ...bg, id } : null;
    setScheduleBg(next);
    saveScheduleBg(next ? { id: next.id, bgSettings: next.bgSettings } : null);
  };
  /** Same, from a CSS background (+ the Media upload it came from); the built-in ones are found by their CSS. */
  const handleAllBackgroundCss = (css: string | null, mediaId?: string) => {
    if (!css) return handleAllBackground(null, null);
    const id = mediaId || SAMPLE_BACKGROUNDS.find((b) => b.css === css)?.id || null;
    handleAllBackground({ background: css, bgMediaId: mediaId, bgSettings: scheduleBgRef.current?.bgSettings ?? DEFAULT_BG_SETTINGS }, id);
  };
  const handleAllBgSettings = (next: BackgroundSettings) => {
    const items = scheduleRef.current.map((i) => ({ ...i, bgSettings: next }));
    setScheduleItems(items);
    refreshLiveBackground(items);
    const cur = scheduleBgRef.current;
    if (!cur) return;
    setScheduleBg({ ...cur, bgSettings: next });
    saveScheduleBg({ id: cur.id, bgSettings: next });
  };
  const handleItemStyle = (itemId: string, next: TextStyle | null) => {
    const items = scheduleItems.map((i) => (i.id === itemId ? { ...i, textStyle: next } : i));
    setScheduleItems(items);
    refreshLiveStyle(globalStyle, items);
  };
  /**
   * 2026-11-25 (Jarvis): text size of ONE slide (× the item / global size); 1 = remove. On air right away.
   * A song item that follows its My Song saves the size ON THE SONG, so every copy (and the next time
   * the song is added) gets it; other items (hymns, "para sa schedule na ito lang") keep it on the item.
   */
  const handleSlideScale = (itemId: string, slideIdx: number, scale: number) => {
    const sizeScale = clampSlideScale(scale);
    const target = scheduleItems.find((i) => i.id === itemId);
    const slide = target?.slides[slideIdx];
    const prevSongs = songsRef.current;
    const song = target?.songId && prevSongs ? prevSongs.find((x) => x.id === target.songId) : undefined;
    if (target && slide && song && prevSongs && scheduleLoaded.current) {
      // first time: start from the sizes this item already has, so they aren't lost
      const sizes: Record<string, number> = { ...(song.slideSizes ?? Object.fromEntries(target.slides.filter((x) => x.sizeScale).map((x) => [slideSizeKey(x.label, x.text), x.sizeScale!]))) };
      const key = slideSizeKey(slide.label, slide.text);
      if (sizeScale) sizes[key] = sizeScale;
      else delete sizes[key];
      const next = prevSongs.map((x) => (x.id === song.id ? { ...x, slideSizes: sizes } : x));
      applySongs(next); // schedule copies + live follow right away
      saveSongsDiff(prevSongs, next)
        .then((ok) => !ok && setSongEditNotice("The slide size is in the schedule, but it was not saved to My Songs. Please try again."))
        .catch(() => setSongEditNotice("The slide size is in the schedule, but it was not saved to My Songs. Please try again."));
      return;
    }
    const items = scheduleItems.map((i) => {
      if (i.id !== itemId || !i.slides[slideIdx]) return i;
      const slides = i.slides.map((sl, k) => {
        if (k !== slideIdx) return sl;
        const { sizeScale: _old, ...rest } = sl;
        return sizeScale ? { ...rest, sizeScale } : rest;
      });
      return { ...i, slides };
    });
    setScheduleItems(items);
    refreshLiveStyle(globalStyle, items);
  };

  // ---------- 2026-11-25 (Jarvis): edit ONE slide (✏️ / F2) and "Hatiin sa 2" (lib/slideEdit.ts) ----------
  const [slideEdit, setSlideEdit] = useState<{ itemId: string; slideIdx: number; title: string; initial: string; savesTo: "song" | "item"; hasChords: boolean } | null>(null);
  /** What the editor starts with: the song's own lines (linked My Song) or the item's slide text. */
  const slideEditSource = (item: ScheduleItem | undefined, idx: number) => {
    const slide = item?.slides[idx];
    if (!item || !slide || slide.image || !slide.text) return null;
    const song = item.songId ? songsRef.current?.find((x) => x.id === item.songId) : undefined;
    const raw = song ? slideRawText(song.lyrics, idx, slide.text) : null;
    return raw !== null && song
      ? { song, initial: raw, savesTo: "song" as const, hasChords: !!slide.chords }
      : { song: undefined, initial: slide.chords || slide.text, savesTo: "item" as const, hasChords: !!slide.chords };
  };
  const openSlideEdit = (item: ScheduleItem | undefined, idx: number) => {
    const src = slideEditSource(item, idx);
    if (!item || !src) return;
    setSlideEdit({ itemId: item.id, slideIdx: idx, title: `Slide ${idx + 1} · ${cleanTitle(item.slides[idx].label)}`, initial: src.initial, savesTo: src.savesTo, hasChords: src.hasChords });
  };
  /** Saves the edited lines of slide `idx` (a blank line = more slides). */
  const saveSlideEdit = (itemId: string, idx: number, block: string) => {
    const item = scheduleRef.current.find((i) => i.id === itemId);
    const src = slideEditSource(item, idx);
    if (!item || !src || countPieces(block) === 0) return;
    const extra = countPieces(block) - 1;
    const prevSongs = songsRef.current;
    const newLyrics = src.song ? replaceSlideInLyrics(src.song.lyrics, idx, block, item.slides[idx].text) : null;
    // the items whose slides change (every copy of a linked song)
    const touched = new Set(src.song && newLyrics !== null ? scheduleRef.current.filter((i) => i.songId === src.song!.id).map((i) => i.id) : [itemId]);
    // a slide AFTER the edited one is on air: keep the same words on air when slides are added
    if (extra) setLiveState((prev) => (prev.activeScheduleItemId && touched.has(prev.activeScheduleItemId) && prev.activeSlideIndex > idx ? { ...prev, activeSlideIndex: prev.activeSlideIndex + extra } : prev));
    if (src.song && newLyrics !== null && prevSongs) {
      if (newLyrics.length > 10000) return setSongEditNotice("The song is too long (max 10,000 characters) — not saved.");
      const now = new Date().toISOString();
      const next = prevSongs.map((x) => (x.id === src.song!.id ? { ...x, lyrics: newLyrics, updatedAt: now } : x));
      applySongs(next); // all copies + the Live follow
      saveSongsDiff(prevSongs, next)
        .then((ok) => setSongEditNotice(ok ? `Saved the slide in "${src.song!.title}" (My Songs).` : "The change is in the schedule, but it was not saved to My Songs. Please try again."))
        .catch(() => setSongEditNotice("The change is in the schedule, but it was not saved to My Songs. Please try again."));
      return;
    }
    const pieces = editedSlides(block, item.slides[idx]);
    const items = scheduleRef.current.map((i) =>
      i.id !== itemId
        ? i
        : { ...i, slides: [...i.slides.slice(0, idx), ...pieces, ...i.slides.slice(idx + 1)], activeSlideIndex: i.activeSlideIndex > idx ? i.activeSlideIndex + extra : i.activeSlideIndex },
    );
    commitSchedule(items);
    if (extra) setSongEditNotice(`Slide split — now ${pieces.length} slides (for this schedule only).`);
  };
  /** B: one click — split the slide in the middle. */
  const quickSplit = (item: ScheduleItem | undefined, idx: number) => {
    const src = slideEditSource(item, idx);
    if (!item || !src || !canSplit(src.initial)) return;
    saveSlideEdit(item.id, idx, splitInHalf(src.initial));
  };

  // 2026-11-07 (Mira): Presentation themes — text style + background in one click (lib/presentationThemes.ts).
  const [themeStore, setThemeStore] = useState<ThemeStore>(loadThemeStore);
  const updateThemeStore = (next: ThemeStore) => {
    setThemeStore(next);
    saveThemeStore(next);
  };
  /** Background of the default theme, for new songs / verses (null = keep the old behavior). */
  const [defaultThemeBg, setDefaultThemeBg] = useState<ItemBg | null>(null);
  // 2026-11-17: the whole-schedule background (picked in the Media tab or on the phone). Only its id
  // is saved (lib/scheduleStore.ts); the picture is read from the media database when the page opens.
  const [scheduleBg, setScheduleBg] = useState<(ItemBg & { id: string }) | null>(null);
  const scheduleBgRef = useRef(scheduleBg);
  scheduleBgRef.current = scheduleBg;
  useEffect(() => {
    const saved = loadScheduleBg();
    if (!saved) return;
    let alive = true;
    resolveSongBackground(saved.id).then((r) => {
      if (alive && r.css) setScheduleBg({ id: saved.id, background: r.css, bgMediaId: r.mediaId, bgSettings: saved.bgSettings });
    });
    return () => {
      alive = false;
    };
  }, []);
  /** Background for NEW items: the whole-schedule one when set, else the default theme's. */
  const newItemBg = scheduleBg ?? defaultThemeBg;
  defaultThemeBgRef.current = newItemBg;
  useEffect(() => {
    const t = findTheme(themeStore, themeStore.defaultId);
    if (!t) return setDefaultThemeBg(null);
    let alive = true;
    resolveThemeBg(t).then((bg) => alive && setDefaultThemeBg(bg));
    return () => {
      alive = false;
    };
  }, [themeStore]);
  const themeUndoRef = useRef<{ items: ScheduleItem[]; global: TextStyle; defaultId: string | null; allBg: (ItemBg & { id: string }) | null } | null>(null);
  const [canUndoTheme, setCanUndoTheme] = useState(false);
  const bgFields = (bg: ItemBg) => ({ background: bg.background, bgMediaId: bg.bgMediaId, bgSettings: bg.bgSettings });

  const handleApplyTheme = async (theme: PresentationTheme, scope: ThemeScope): Promise<string | null> => {
    const bg = await resolveThemeBg(theme);
    if (!bg) return "The theme's picture/video is not in this browser (deleted or not synced yet).";
    if (scope === "item") {
      const target = currentScheduleItem;
      if (!target) return "Choose an item in the Schedule first.";
      const items = scheduleItems.map((i) => (i.id === target.id ? { ...i, textStyle: { ...theme.textStyle }, ...bgFields(bg) } : i));
      setScheduleItems(items);
      refreshLiveStyle(globalStyle, items);
      refreshLiveBackground(items);
      setCanUndoTheme(false);
      return null;
    }
    themeUndoRef.current = { items: scheduleItems, global: globalStyle, defaultId: themeStore.defaultId, allBg: scheduleBg };
    // 2026-11-17: a theme for the whole schedule replaces the "Buong schedule" background
    setScheduleBg(null);
    saveScheduleBg(null);
    const nextGlobal = { ...theme.textStyle };
    // every item takes the theme; PowerPoint slides keep their own background (slide.background wins)
    const items = scheduleItems.map((i) => ({ ...i, textStyle: null, ...bgFields(bg) }));
    setGlobalStyle(nextGlobal);
    saveTextStyle(nextGlobal);
    setScheduleItems(items);
    refreshLiveStyle(nextGlobal, items);
    refreshLiveBackground(items);
    updateThemeStore({ ...themeStore, defaultId: theme.id });
    setCanUndoTheme(true);
    return null;
  };
  const handleUndoTheme = () => {
    const u = themeUndoRef.current;
    if (!u) return;
    themeUndoRef.current = null;
    setCanUndoTheme(false);
    setGlobalStyle(u.global);
    saveTextStyle(u.global);
    setScheduleItems(u.items);
    refreshLiveStyle(u.global, u.items);
    refreshLiveBackground(u.items);
    updateThemeStore({ ...themeStore, defaultId: u.defaultId });
    setScheduleBg(u.allBg);
    saveScheduleBg(u.allBg ? { id: u.allBg.id, bgSettings: u.allBg.bgSettings } : null);
  };
  const handleSaveTheme = (name: string) => {
    const t = themeFromItem(name, styleFor(currentScheduleItem), currentScheduleItem);
    updateThemeStore({ ...themeStore, custom: [...themeStore.custom, t] });
  };
  const handleRenameTheme = (id: string, name: string) =>
    updateThemeStore({ ...themeStore, custom: themeStore.custom.map((t) => (t.id === id ? { ...t, name: name.trim().slice(0, 40) } : t)) });
  const handleDeleteTheme = (id: string) =>
    updateThemeStore({ defaultId: themeStore.defaultId === id ? null : themeStore.defaultId, custom: themeStore.custom.filter((t) => t.id !== id) });

  // Helper actions
  const handleAddSongToSchedule = (song: SongItem): ScheduleItem => {
    const newItem: ScheduleItem = {
      id: `sched-${Date.now()}`,
      title: `${scheduleItems.length + 1}. ${song.title}`,
      type: "song",
      slides: song.slides,
      activeSlideIndex: 0,
      background: song.defaultBackground,
      // 2026-11-07: default presentation theme's background, unless the My Song has its own
      ...(newItemBg && !song.bgMediaId && !song.bgId ? bgFields(newItemBg) : {}),
      // 2026-11-06: My Song's own background (picture / video upload + dim / fit / blur)
      ...(song.bgMediaId ? { bgMediaId: song.bgMediaId } : {}),
      ...(song.bgId && song.bgSettings ? { bgSettings: song.bgSettings } : {}),
      // 2026-11-07: remember the My Song, so editing it updates this item (and the live screen)
      ...(song.source === "user" && SONG_ID_RE.test(song.id) ? { songId: song.id, songBg: songBgSig(song) } : {}),
      // 2026-11-08: key for the Stage screen
      ...(song.key ? { songKey: song.key } : {}),
    };
    setScheduleItems((prev) => [...prev, newItem]);
    setSelectedScheduleIndex(scheduleItems.length);
    setSelectedSlideIndex(0);
    return newItem;
  };

  // 2026-10-20 (Jarvis): put a specific slide of a schedule item on air (used by GO LIVE / Page Down
  // and by double-click on a slide, a schedule item, or a song in the library).
  const goLiveAt = (item: ScheduleItem | undefined, slideIdx: number) => {
    const slide = item?.slides?.[slideIdx];
    if (!item || !slide) return;
    setLiveState((prev) => ({
      ...prev,
      isLive: true,
      isBlackout: false,
      isClearText: false,
      isLogo: false,
      activeScheduleItemId: item.id,
      activeSlideIndex: slideIdx,
      currentSlideLabel: slide.label,
      currentSlideText: slide.text,
      nextSlideText: item.slides[slideIdx + 1]?.text || item.slides[slideIdx + 1]?.label || "",
      // 2026-11-08: Stage screen (musicians) — chords + key; the projector ignores these
      currentSlideChords: slide.chords,
      nextSlideChords: item.slides[slideIdx + 1]?.chords,
      songKey: item.songKey,
      // 2026-10-28: PowerPoint slides carry their own background / picture / notes.
      backgroundMediaUrl: slide.background || item.background || "linear-gradient(135deg, #1e3a8a 0%, #0f172a 100%)",
      currentSlideImage: slide.image,
      currentSlideTextColor: slide.textColor,
      currentSlideNotes: slide.notes,
      textStyle: styleFor(item, slideIdx),
      backgroundSettings: item.bgSettings,
      backgroundVideoId: videoOf(item, slide),
    }));
  };

  /** Double-click a song in the library: add it to the schedule and go live with its first slide. */
  const handleLiveSong = (song: SongItem) => {
    const item = handleAddSongToSchedule(song);
    goLiveAt(item, 0);
  };

  // 2026-10-20 (Jarvis): scripture comes in as a passage (1+ verses → 1 slide per verse),
  // from built-in samples or an imported full Bible (BibleLibrary).
  const handleAddPassage = (p: Passage): ScheduleItem => {
    const newItem: ScheduleItem = {
      id: `sched-${Date.now()}`,
      title: `${scheduleItems.length + 1}. ${p.title}`,
      type: "scripture",
      slides: p.slides,
      activeSlideIndex: 0,
      background: "linear-gradient(135deg, #0284c7 0%, #082f49 100%)",
      // 2026-11-07: default presentation theme's background (2026-11-17: or the whole-schedule one)
      ...(newItemBg ? bgFields(newItemBg) : {}),
    };
    setScheduleItems((prev) => [...prev, newItem]);
    setSelectedScheduleIndex(scheduleItems.length);
    setSelectedSlideIndex(0);
    return newItem;
  };

  // 2026-10-29 (Jarvis): through goLiveAt (same screen as before) so the live item is known —
  // the phone remote's Next/Prev need it to step through the verses.
  const handleLivePassage = (p: Passage) => {
    goLiveAt(handleAddPassage(p), 0);
  };

  // 2026-10-28 (Jarvis): PowerPoint deck (Presentations tab) → schedule item, 1 PPT slide = 1 slide.
  const handleAddPresentation = (p: StoredPresentation): ScheduleItem => {
    const newItem: ScheduleItem = {
      id: `sched-${Date.now()}`,
      title: `${scheduleItems.length + 1}. ${p.name}`,
      type: "presentation",
      slides: p.slides,
      activeSlideIndex: 0,
    };
    setScheduleItems((prev) => [...prev, newItem]);
    setSelectedScheduleIndex(scheduleItems.length);
    setSelectedSlideIndex(0);
    return newItem;
  };

  const handleLivePresentation = (p: StoredPresentation) => {
    goLiveAt(handleAddPresentation(p), 0);
  };

  const handleGoLive = () => {
    if (!currentScheduleItem || !currentPreviewSlide) return;
    goLiveAt(currentScheduleItem, selectedSlideIndex);
  };

  const handleToggleBlack = () => {
    setLiveState((prev) => ({ ...prev, isBlackout: !prev.isBlackout }));
  };

  const handleToggleClear = () => {
    setLiveState((prev) => ({ ...prev, isClearText: !prev.isClearText }));
  };

  const handleToggleLogo = () => {
    setLiveState((prev) => ({ ...prev, isLogo: !prev.isLogo }));
  };

  const handleSendNurseryAlert = () => {
    if (!customAlertInput) return;
    setLiveState((prev) => ({
      ...prev,
      nurseryAlertText: customAlertInput,
      nurseryAlertActive: !prev.nurseryAlertActive,
    }));
  };

  // 2026-11-15 (Mira): announcement on the Stage screen only (the projector ignores these fields)
  const sendStageMessage = (text: string, blink: boolean) => {
    const t = text.trim().slice(0, STAGE_MSG_MAX);
    if (!t) return;
    setLiveState((prev) => ({ ...prev, stageMessageText: t, stageMessageActive: true, stageMessageBlink: blink, stageMessageAt: Date.now() }));
  };
  const hideStageMessage = () => setLiveState((prev) => ({ ...prev, stageMessageActive: false }));
  const toggleStageBlink = () =>
    setStageMsgBlink((b) => {
      try {
        localStorage.setItem(STAGE_BLINK_KEY, b ? "0" : "1");
      } catch {
        /* storage blocked: just don't remember */
      }
      return !b;
    });

  const handleMoveScheduleItem = (index: number, direction: "up" | "down") => {
    if ((direction === "up" && index === 0) || (direction === "down" && index === scheduleItems.length - 1)) return;
    const newItems = [...scheduleItems];
    const targetIndex = direction === "up" ? index - 1 : index + 1;
    const temp = newItems[index];
    newItems[index] = newItems[targetIndex];
    newItems[targetIndex] = temp;
    setScheduleItems(newItems);
    setSelectedScheduleIndex(targetIndex);
  };

  // 2026-12-11 (Jarvis): drag-to-reorder (laptop Schedule + phone remote "reorder"). The selected item
  // stays selected (followed by id); LIVE is tracked by id, so it is not affected.
  const handleReorderScheduleItem = (from: number, to: number) => {
    if (from === to || from < 0 || from >= scheduleItems.length) return;
    const selId = scheduleItems[selectedScheduleIndex]?.id;
    const newItems = moveItem(scheduleItems, from, to);
    setScheduleItems(newItems);
    const sel = newItems.findIndex((i) => i.id === selId);
    if (sel >= 0) setSelectedScheduleIndex(sel);
  };

  const handleDeleteScheduleItem = (index: number) => {
    if (scheduleItems.length <= 1) return;
    const newItems = scheduleItems.filter((_, i) => i !== index);
    setScheduleItems(newItems);
    setSelectedScheduleIndex(Math.max(0, index - 1));
    setSelectedSlideIndex(0);
  };

  // ---------- 2026-10-29 (Jarvis): phone remote (same WiFi; see lib/remoteLink.ts) ----------
  /** Puts a slide on air and makes the laptop's Schedule/Preview follow it. */
  const liveAndSelect = (itemId: string, slideIdx: number) => {
    const idx = scheduleItems.findIndex((i) => i.id === itemId);
    const item = scheduleItems[idx];
    if (!item || !item.slides[slideIdx]) return;
    setSelectedScheduleIndex(idx);
    setSelectedSlideIndex(slideIdx);
    goLiveAt(item, slideIdx);
  };
  const handleRemoteCmd = (cmd: RemoteCmd) => {
    switch (cmd.type) {
      case "black":
        return handleToggleBlack();
      case "clear":
        return handleToggleClear();
      case "logo":
        return handleToggleLogo();
      case "golive":
        return handleGoLive();
      case "next":
      case "prev": {
        const step = cmd.type === "next" ? 1 : -1;
        const onAir = scheduleItems.find((i) => i.id === liveState.activeScheduleItemId);
        if (onAir) return liveAndSelect(onAir.id, liveState.activeSlideIndex + step);
        // nothing on air yet: Next = put the laptop's preview slide on air
        if (step === 1) handleGoLive();
        return;
      }
      case "live":
        return liveAndSelect(cmd.itemId, cmd.slide);
      case "select": {
        const idx = scheduleItems.findIndex((i) => i.id === cmd.itemId);
        if (idx < 0 || !scheduleItems[idx].slides[cmd.slide]) return;
        setSelectedScheduleIndex(idx);
        setSelectedSlideIndex(cmd.slide);
        return;
      }
      case "alert":
        if (cmd.text.trim()) setCustomAlertInput(cmd.text);
        setLiveState((prev) => ({
          ...prev,
          nurseryAlertText: cmd.text.trim() ? cmd.text : prev.nurseryAlertText,
          nurseryAlertActive: cmd.show && !!(cmd.text.trim() || prev.nurseryAlertText),
        }));
        return;
      case "stage-msg":
        if (cmd.show) sendStageMessage(cmd.text, cmd.blink);
        else hideStageMessage();
        return;
    }
  };
  // ---------- 2026-11-08 (Mira): phone changes the schedule + Bible (Library tab) ----------
  /** Latest handlers, for commands that finish after an await (Bible loads from the database). */
  const latest = useRef({ handleAddPassage, handleLivePassage, handleAddSongToSchedule, goLiveAt, handleItemBackground, handleAllBackgroundCss });
  latest.current = { handleAddPassage, handleLivePassage, handleAddSongToSchedule, goLiveAt, handleItemBackground, handleAllBackgroundCss };
  const bibleCache = useRef<WtpBible | null>(null);
  const loadBibleFor = async (id: string): Promise<WtpBible | null> => {
    if (bibleCache.current?.id === id) return bibleCache.current;
    const b = await getBible(id).catch(() => null);
    if (b) bibleCache.current = b;
    return b;
  };
  const findSong = (id: string): SongItem | undefined => {
    const sample = SAMPLE_SONGS.find((s) => s.id === id);
    if (sample) return sample;
    const mine = songsRef.current?.find((s) => s.id === id);
    return mine ? toSongItem(mine) : undefined;
  };
  const handleRemoteScheduleCmd = (cmd: RemoteCmd): boolean => {
    switch (cmd.type) {
      case "add-song": {
        const song = findSong(cmd.songId);
        if (!song || song.slides.length === 0) return true;
        if (!song.bgId) {
          const item = handleAddSongToSchedule(song);
          if (cmd.live) goLiveAt(item, 0);
          return true;
        }
        // 2026-11-14: the My Song's own picture / video background (the phone used to add it without)
        resolveSongBackground(song.bgId).then((r) => {
          const withBg = r.css ? { ...song, defaultBackground: r.css, bgMediaId: r.mediaId } : song;
          const item = latest.current.handleAddSongToSchedule(withBg);
          if (cmd.live) latest.current.goLiveAt(item, 0);
        });
        return true;
      }
      case "remove": {
        const idx = scheduleItems.findIndex((i) => i.id === cmd.itemId);
        if (idx >= 0) handleDeleteScheduleItem(idx);
        return true;
      }
      case "move": {
        const idx = scheduleItems.findIndex((i) => i.id === cmd.itemId);
        if (idx >= 0) handleMoveScheduleItem(idx, cmd.dir);
        return true;
      }
      // 2026-12-11 (Jarvis): drag-to-reorder from the phone
      case "reorder": {
        const idx = scheduleItems.findIndex((i) => i.id === cmd.itemId);
        if (idx >= 0) handleReorderScheduleItem(idx, cmd.to);
        return true;
      }
      case "bible-lookup":
        loadBibleFor(cmd.bibleId).then((b) =>
          remote.publishLookup(
            b ? lookupVerses(b, { ref: cmd.ref, book: cmd.book, chapter: cmd.chapter }, cmd.reqId) : { reqId: cmd.reqId, ok: false, error: "This Bible is not on the laptop." },
          ),
        );
        return true;
      case "add-verses":
        loadBibleFor(cmd.bibleId).then((b) => {
          const p = b && passageFor(b, cmd.book, cmd.chapter, cmd.verses);
          if (!p) return;
          if (cmd.live) latest.current.handleLivePassage(p);
          else latest.current.handleAddPassage(p);
        });
        return true;
      // 2026-11-17 (Jarvis): lyrics background picked on the phone — one item or the whole schedule
      case "set-bg": {
        const apply = (css: string | null, mediaId?: string) => {
          if (cmd.scope === "all") return latest.current.handleAllBackgroundCss(css, mediaId);
          if (cmd.itemId && scheduleRef.current.some((i) => i.id === cmd.itemId)) latest.current.handleItemBackground(cmd.itemId, css, mediaId);
        };
        if (!cmd.bgId) apply(null);
        // a picture / video that is not in this browser (deleted, not synced yet) changes nothing
        else resolveSongBackground(cmd.bgId).then((r) => r.css && apply(r.css, r.mediaId));
        return true;
      }
      // 2026-11-22 (Mira): phone opens the projector / Stage window here, on the saved screen.
      // No click on the laptop, so Chrome needs "Pop-ups: Allow" for this site (else the notice says "blocked").
      case "open-output":
        void handleOpenOutput(true, cmd.kind);
        return true;
      // 2026-12-08 (Mira): edit / split one slide from the phone — same save as the laptop's ✏️ / F2.
      // Only when the slide still shows the text the phone saw (the schedule may have changed meanwhile).
      case "edit-slide": {
        const item = scheduleRef.current.find((i) => i.id === cmd.itemId);
        const slide = item?.slides[cmd.slide];
        if (!item || !slide || remoteSlideText(slide.text) !== cmd.expect) {
          setSongEditNotice("The edit from the phone was not saved — the slide has changed. Please try again.");
          return true;
        }
        saveSlideEdit(item.id, cmd.slide, cmd.block);
        return true;
      }
      // 2026-12-13 (Mira): Itsura tab of the phone's ✏️ edit box — same save as the laptop's
      case "item-look":
        saveItemLook(cmd.itemId, { ...(cmd.bg !== undefined ? { bg: cmd.bg } : {}), ...(cmd.style !== undefined ? { style: cmd.style } : {}) });
        return true;
      // 2026-12-08 (Mira): − / + text size from the phone's Live tab — same as the laptop's per-slide size
      case "slide-size": {
        const item = scheduleRef.current.find((i) => i.id === cmd.itemId);
        if (item?.slides[cmd.slide]) handleSlideScale(item.id, cmd.slide, cmd.scale);
        return true;
      }
      // 2026-12-09 (Mira): new My Song typed on the phone — saved like "+ New song" here, then Add / LIVE if asked
      case "new-song": {
        const prevSongs = songsRef.current;
        if (!prevSongs) {
          setSongEditNotice("The new song from the phone could not be saved — My Songs cannot be opened in this browser.");
          return true;
        }
        if (prevSongs.length >= MY_SONGS_LIMITS.MAX_SONGS) {
          setSongEditNotice(`Could not save "${cmd.title}" from the phone — My Songs is full (max ${MY_SONGS_LIMITS.MAX_SONGS}).`);
          return true;
        }
        const song = sanitizeSong({ title: cmd.title, author: cmd.author, key: cmd.key, lyrics: cmd.lyrics });
        if (!song) {
          setSongEditNotice(`Could not save "${cmd.title}" from the phone — there are no lyrics to show.`);
          return true;
        }
        const next = [...prevSongs, song];
        applySongs(next); // the phone's Library list follows (songsTick)
        saveSongsDiff(prevSongs, next)
          .then((ok) => setSongEditNotice(ok ? `New song from the phone: "${song.title}" (now in My Songs).` : `Could not save to My Songs: "${song.title}" from the phone. Please try again.`))
          .catch(() => setSongEditNotice(`Could not save to My Songs: "${song.title}" from the phone. Please try again.`));
        if (cmd.then !== "none") {
          const item = handleAddSongToSchedule(toSongItem(song));
          if (cmd.then === "live") goLiveAt(item, 0);
        }
        return true;
      }
      default:
        return false;
    }
  };
  /** 2026-12-08 (Mira): background picture / video uploaded from the phone → Media (same limits as the Media tab). */
  const saveRemoteUpload = async (file: File): Promise<string> => {
    const video = file.type.startsWith("video/");
    const { items } = await listMedia();
    const count = items.filter((m) => m.kind === (video ? "video" : "image")).length;
    const max = video ? MEDIA_LIMITS.MAX_VIDEOS : MEDIA_LIMITS.MAX_IMAGES;
    if (count >= max) throw new Error(`No more room for ${video ? "videos" : "pictures"} in the laptop's Media (max ${max}). Delete some there first.`);
    return video ? addVideoFile(file) : addImageFile(file);
  };
  // 2026-11-16: phone remote is a paid feature (Basic / Pro) — lib/entitlements.ts
  const auth = useAuth();
  const remoteAllowed = auth.status === "loading" ? null : hasFeature(planFromRoles(auth.roles), "remote");
  const remote = useRemoteHost(
    (cmd) => {
      if (!handleRemoteScheduleCmd(cmd)) handleRemoteCmd(cmd);
    },
    remoteAllowed,
    // 2026-12-08 (Mira): background picture / video uploaded from the phone → Media, same as the Media tab's upload
    saveRemoteUpload,
  );
  // 2026-11-17: Media uploads for the phone's Background picker — a tiny JPEG of each (the files stay here)
  // 2026-12-13 (Mira): also while the ✏️ edit box is open — its Itsura tab uses the same list
  const [remoteUploads, setRemoteUploads] = useState<RemoteBackground[]>([]);
  const [uploadsReady, setUploadsReady] = useState(false);
  const wantUploads = remote.availability === "ready" || !!slideEdit;
  useEffect(() => {
    if (!wantUploads) return;
    let alive = true;
    const load = async () => {
      const items = await listMedia()
        .then((r) => r.items)
        .catch(() => []);
      const out: RemoteBackground[] = [];
      for (const m of items) {
        const thumb = m.thumbUrl ? await tinyPicture(m.thumbUrl) : "";
        if (thumb) out.push({ id: m.id, name: m.name.slice(0, 60), kind: m.kind, thumb });
      }
      if (alive) {
        setRemoteUploads(out);
        setUploadsReady(true);
      }
    };
    void load();
    const stop = watchMedia(() => void load());
    return () => {
      alive = false;
      stop();
    };
  }, [wantUploads]);
  // 2026-12-13 (Mira): Itsura tab of the ✏️ edit box (laptop + phone) — background + own text style of ONE item
  const lookBackgrounds: RemoteBackground[] = [...SAMPLE_BACKGROUNDS.map((b): RemoteBackground => ({ id: b.id, name: b.name, kind: "built-in", css: b.css })), ...remoteUploads];
  const lookFor = (itemId: string): SlideLook | undefined => {
    const it = scheduleItems.find((i) => i.id === itemId);
    if (!it) return undefined;
    return { backgrounds: uploadsReady ? lookBackgrounds : null, bg: backgroundIdOf(it) ?? null, currentCss: it.background, style: it.textStyle ?? null, globalStyle };
  };
  /** Saves the Itsura change (from the laptop or the phone). Style first (sync), then the background (a Media file is read). */
  const saveItemLook = (itemId: string, change: SlideLookChange) => {
    if (!scheduleRef.current.some((i) => i.id === itemId)) return;
    if (change.style !== undefined) {
      const items = scheduleRef.current.map((i) => (i.id === itemId ? { ...i, textStyle: change.style } : i));
      scheduleRef.current = items;
      setScheduleItems(items);
      refreshLiveStyle(globalStyle, items);
    }
    if (change.bg === undefined) return;
    const apply = (css: string | null, mediaId?: string) => {
      const items = scheduleRef.current.map((i) => (i.id === itemId ? { ...i, background: css || undefined, bgMediaId: (css && mediaId) || undefined } : i));
      scheduleRef.current = items;
      setScheduleItems(items);
      refreshLiveBackground(items);
    };
    if (change.bg === null) apply(null);
    // a picture / video that is not in this browser (deleted, not synced yet) changes nothing
    else
      resolveSongBackground(change.bg).then((r) =>
        r.css ? apply(r.css, r.mediaId) : setSongEditNotice("The background was not applied — the file is no longer in this browser's Media."),
      );
  };
  // Library for the phones: song titles (Hymns + My Songs, no lyrics) + imported Bibles
  const [bibleList, setBibleList] = useState<BibleMeta[]>([]);
  useEffect(() => {
    let alive = true;
    const load = () =>
      listBibles()
        .then(({ bibles }) => {
          if (alive) setBibleList(bibles);
          bibleCache.current = null; // a Bible may have been replaced
        })
        .catch(() => undefined);
    load();
    const stop = watchBibles(load);
    return () => {
      alive = false;
      stop();
    };
  }, []);
  useEffect(() => {
    if (remote.availability !== "ready") return;
    const toEntry = (s: SongItem, mine: boolean): RemoteLibrary["songs"][number] => ({
      id: s.id,
      title: s.title,
      ...(s.author ? { author: s.author } : {}),
      ...(s.key ? { key: s.key } : {}),
      chords: s.slides.some((x) => x.chords),
      mine,
      slides: s.slides.length,
    });
    const mine = (songsRef.current ?? []).map((s) => toEntry(toSongItem(s), true));
    remote.publishLibrary({
      songs: [...mine, ...SAMPLE_SONGS.map((s) => toEntry(s, false))].filter((s) => s.slides > 0),
      bibles: bibleList.map((b) => ({ id: b.id, name: b.name, shortName: b.shortName, language: b.language })),
      // 2026-11-17: backgrounds the phone can pick (built-in + Media uploads as tiny pictures)
      backgrounds: [...SAMPLE_BACKGROUNDS.map((b): RemoteBackground => ({ id: b.id, name: b.name, kind: "built-in", css: b.css })), ...remoteUploads],
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [remote.availability, remote.publishLibrary, songsTick, bibleList, remoteUploads]);
  // 2026-10-29: Output toolbar panels (one open at a time; X / Esc / same button closes)
  const [tool, setTool] = useState<null | "projector" | "phone" | "style" | "theme">(null);
  // 2026-11-06: custom Logo screen (picture / video + title) — merged into what the screens show
  const logo = useLogoFrame();
  const shownLive = withLogo(liveState, logo);
  const [logoOpen, setLogoOpen] = useState(false);
  const popoverRef = useRef<HTMLDivElement | null>(null);
  useEffect(() => {
    if (!tool) return;
    popoverRef.current?.scrollIntoView({ block: "nearest", behavior: "smooth" });
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setTool(null);
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [tool]);

  useEffect(() => {
    if (remote.availability !== "ready") return;
    const onAir = scheduleItems.find((i) => i.id === liveState.activeScheduleItemId);
    const nextSlide = onAir?.slides[liveState.activeSlideIndex + 1];
    remote.publish({
      live: shownLive,
      next: nextSlide
        ? {
            label: nextSlide.label,
            text: nextSlide.text,
            image: nextSlide.image,
            background: nextSlide.background || onAir?.background,
            textColor: nextSlide.textColor,
            textStyle: styleFor(onAir, liveState.activeSlideIndex + 1),
            bgSettings: onAir?.bgSettings,
          }
        : null,
      selected: { itemId: currentScheduleItem?.id ?? null, slide: selectedSlideIndex },
      // 2026-12-08 (Mira): + what the phone's ✏️ edit box starts with (same source as the laptop's ✏️ / F2)
      schedule: scheduleForRemote(scheduleItems, (item, idx) => {
        const src = slideEditSource(item, idx);
        return src && { initial: src.initial, savesTo: src.savesTo, hasChords: src.hasChords };
      }),
      allBg: scheduleBg?.id ?? null,
      globalStyle, // 2026-12-13: the phone's Itsura tab starts from it
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [remote.availability, remote.publish, liveState, logo, scheduleItems, currentScheduleItem?.id, selectedSlideIndex, scheduleBg?.id, globalStyle]);

  // Keyboard shortcut simulation handler
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      // Don't intercept if typing in an input
      // 2026-10-29: SELECT too (font list) — ↑/↓ there must not change slides
      if (["INPUT", "TEXTAREA", "SELECT"].includes((e.target as HTMLElement)?.tagName)) {
        return;
      }
      // Don't drive the live output while a dialog (e.g. Song editor) is open.
      if (document.querySelector('[role="dialog"]')) return;

      // 2026-10-20 (Jarvis): same keys as real EasyWorship 7 (see EW_KEYS).
      const k = e.key.toLowerCase();
      if (e.ctrlKey && k === "b") {
        e.preventDefault();
        handleToggleBlack();
      } else if (e.ctrlKey && k === "c") {
        // Let normal copy work when the user has selected text.
        if (window.getSelection()?.toString()) return;
        e.preventDefault();
        handleToggleClear();
      } else if (e.ctrlKey && k === "l") {
        e.preventDefault();
        handleToggleLogo();
      } else if (e.key === "F2") {
        // 2026-11-25: edit the selected slide
        e.preventDefault();
        openSlideEdit(currentScheduleItem, currentScheduleItem?.slides[selectedSlideIndex] ? selectedSlideIndex : 0);
      } else if (e.key === "PageDown") {
        e.preventDefault();
        handleGoLive();
      } else if (e.key === "Enter" && !e.ctrlKey && !e.altKey && !e.shiftKey && !e.metaKey) {
        // 2026-11-07 (Mira, hiling ni Jack): Enter = GO LIVE with the Preview slide (same as Page Down).
        // Not when a button / link / checkbox has focus — there Enter means "press that control".
        const t = e.target as HTMLElement | null;
        if (e.defaultPrevented || t?.closest('button, a[href], [role="button"], [role="tab"], [role="option"], [role="separator"], input, summary')) return;
        e.preventDefault();
        handleGoLive();
      } else if (["ArrowDown", "ArrowUp", "ArrowRight", "ArrowLeft"].includes(e.key)) {
        // a focused control that uses arrows itself (e.g. the panel resize handle) wins
        if (e.defaultPrevented) return;
        e.preventDefault();
        const step = e.key === "ArrowDown" || e.key === "ArrowRight" ? 1 : -1;
        // 2026-11-07 (Mira, hiling ni Jack): when something is on air, ↑/← = previous and ↓/→ = next
        // LIVE slide (same as the phone remote's Prev/Next; Preview follows). Stops at the item's first/last slide.
        const onAir = liveState.isLive ? scheduleItems.find((i) => i.id === liveState.activeScheduleItemId) : undefined;
        if (onAir) {
          liveAndSelect(onAir.id, liveState.activeSlideIndex + step);
          return;
        }
        // nothing on air: arrows only move the Preview selection (as before)
        if (currentScheduleItem && selectedSlideIndex + step >= 0 && selectedSlideIndex + step < currentScheduleItem.slides.length) {
          setSelectedSlideIndex((prev) => prev + step);
        }
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [currentScheduleItem, selectedSlideIndex, liveState, scheduleItems]);

  // 2026-10-28 (Jarvis): redesign — titles are stored as "3. Song"; the list shows its own number.
  const cleanTitle = (t: string) => t.replace(/^\d+\.\s*/, "");
  const typeIcon = (type: ScheduleItem["type"]) =>
    type === "song" ? FileMusic : type === "scripture" ? BookOpen : type === "presentation" ? PresentationIcon : type === "media" ? ImageIcon : AlertTriangle;
  const liveOnAir = liveState.isLive && !liveState.isBlackout;
  const liveStateLabel = liveState.isBlackout ? "Black" : liveState.isLogo ? "Logo" : liveState.isClearText ? "Text off" : "On air";
  const libraryTabs: { id: MediaTabType; label: string; icon: React.ElementType; title?: string }[] = [
    { id: "songs", label: "Songs", icon: FileMusic },
    { id: "scriptures", label: "Bibles", icon: BookOpen },
    { id: "media", label: "Media", icon: ImageIcon },
    { id: "presentations", label: "PPT", icon: PresentationIcon, title: "Presentations (PowerPoint)" },
  ];

  return (
    // 2026-11-15 (Sanctuary): on desktop the shell is see-through and Library / Schedule / Output are 3 separate cards
    <div className="panel sim-shell flex h-full min-h-[30rem] w-full flex-col overflow-hidden">
      {/* ===== Toolbar ===== (desktop: Main/Foldback/NDI + clock moved to the app bar; this row only shows when there is a status badge) */}
      <div
        className={`flex h-12 shrink-0 items-center justify-between gap-3 border-b border-line px-3 sm:px-4 lg:h-9 lg:border-0 lg:px-1 ${
          outputCount > 0 || (remote.availability === "ready" && !remote.active) || (remote.active && remote.phones > 0) ? "" : "lg:hidden"
        }`}
      >
        <div className="flex min-w-0 items-center gap-2.5">
          <Layers className="h-4 w-4 shrink-0 text-accent lg:hidden" />
          <h2 className="section-title lg:hidden">Simulator</h2>
          {outputCount > 0 && (
            <span
              className="badge border-transparent bg-ok-soft text-fg"
              title="An output window is connected."
            >
              <span className="h-1.5 w-1.5 rounded-full bg-ok" />
              Output connected{outputCount > 1 ? ` (${outputCount})` : ""}
            </span>
          )}
          {/* 2027-01-02 (Mira): always in view while the projector window is open, away from GO LIVE */}
          {outputCount > 0 && (
            <button onClick={handleCloseOutput} className="btn btn-secondary h-7 px-2 text-xs" title="Close the window on the projector" data-testid="close-output-top">
              <X className="h-3.5 w-3.5" />
              Close output window
            </button>
          )}
          {remote.availability === "ready" && !remote.active && (
            <button
              onClick={() => remote.takeOver()}
              className="badge border-transparent bg-warn-soft text-fg"
              title="The phone is following another Simulator tab. Click to make it follow this one."
              data-testid="remote-takeover"
            >
              <Smartphone className="h-3 w-3" />
              Phone: other tab · Use this one
            </button>
          )}
          {remote.active && remote.phones > 0 && (
            <span className="badge border-transparent bg-ok-soft text-fg" title="A phone remote is connected">
              <Smartphone className="h-3 w-3" />
              Phone{remote.phones > 1 ? ` (${remote.phones})` : ""}
            </span>
          )}
          {/* simulated outputs (Main / Foldback / NDI) are shown in the app bar (Header) since 2026-11-15 */}
        </div>
        <div className="flex shrink-0 items-center gap-2 lg:hidden">
          <span className="hidden font-mono text-xs tabular-nums text-fg-subtle sm:inline">{simulatedTime}</span>
          {/* 2026-11-17 (Jarvis): the "Ask in Chat" button (tablet / phone only) was removed — Jack: no Ask AI there. The Chat tab is in the bottom bar. */}
        </div>
      </div>

      {/* ===== Mobile panel switcher (< lg) ===== */}
      <div className="shrink-0 border-b border-line p-2 lg:hidden">
        <div className="seg grid w-full grid-cols-3" role="tablist" aria-label="Simulator panels">
          {([
            ["library", "Library", FileMusic],
            ["schedule", "Schedule", Sliders],
            ["live", "Live", Tv],
          ] as const).map(([id, text, Icon]) => (
            <button key={id} role="tab" aria-selected={mobilePanel === id} onClick={() => setMobilePanel(id)} className="seg-item w-full">
              <Icon className="h-4 w-4" />
              {text}
              {id === "live" && liveOnAir && <span className="h-2 w-2 rounded-full bg-live" aria-label="on air" />}
            </button>
          ))}
        </div>
      </div>
      {/* Mobile: what is on screen right now (tap to open the Live panel) */}
      {mobilePanel !== "live" && liveState.isLive && (
        <button
          onClick={() => setMobilePanel("live")}
          className="flex min-h-[44px] shrink-0 items-center gap-2 border-b border-line bg-surface-2 px-3 py-2 text-left text-xs lg:hidden"
        >
          <span className="badge badge-live shrink-0">{liveState.isBlackout ? "BLACK" : liveState.isLogo ? "LOGO" : "LIVE"}</span>
          <span className="flex-1 truncate text-fg-muted">
            <strong className="font-semibold text-fg">{liveState.currentSlideLabel}</strong> {liveState.currentSlideText.split("\n")[0]}
          </span>
          <span className="shrink-0 text-fg-subtle">Show ›</span>
        </button>
      )}

      {/* ===== 3 panels ===== */}
      <div
        ref={gridRef}
        className={`relative grid min-h-0 flex-1 grid-cols-1 grid-rows-1 overflow-hidden lg:gap-4 lg:overflow-visible ${
          layout.cols
            ? "lg:grid-cols-[var(--wtp-cols)]"
            : "lg:grid-cols-[minmax(16rem,0.95fr)_minmax(20rem,1.3fr)_minmax(21rem,1.3fr)] 2xl:grid-cols-[minmax(16rem,0.8fr)_minmax(20rem,1.05fr)_minmax(21rem,1.75fr)]"
        }`}
        style={layout.cols ? ({ "--wtp-cols": gridColumns(layout.cols) } as React.CSSProperties) : undefined}
      >
        {/* 2026-11-06: drag handles on the two column borders (desktop) */}
        {edges &&
          ([0, 1] as const).map((edge) => (
            <ResizeHandle
              key={edge}
              axis="x"
              label={edge === 0 ? "Library / Schedule width" : "Schedule / Output width"}
              valueNow={layout.cols ? (edge === 0 ? layout.cols[0] : layout.cols[0] + layout.cols[1]) * 100 : undefined}
              className="-translate-x-1/2"
              style={{ left: edges[edge] }}
              onStart={startColumns}
              onMove={(dx) => moveColumns(edge, dx)}
              onReset={() => setLayout((l) => ({ ...l, cols: null }))}
              testId={`resize-col-${edge}`}
            />
          ))}
        {/* ---------- PANEL 1: LIBRARY ---------- */}
        <LibraryPanel
          libRef={libRef}
          panelVis={panelVis}
          setActiveMediaTab={setActiveMediaTab}
          setNewSongTick={setNewSongTick}
          libraryTabs={libraryTabs}
          activeMediaTab={activeMediaTab}
          searchQuery={searchQuery}
          setSearchQuery={setSearchQuery}
          handleAddSongToSchedule={handleAddSongToSchedule}
          handleLiveSong={handleLiveSong}
          newSongTick={newSongTick}
          libFooterEl={libFooterEl}
          handleAddPassage={handleAddPassage}
          handleLivePassage={handleLivePassage}
          handleAddPresentation={handleAddPresentation}
          handleLivePresentation={handleLivePresentation}
          currentScheduleItem={currentScheduleItem}
          scheduleItems={scheduleItems}
          scheduleBg={scheduleBg}
          handleAllBackgroundCss={handleAllBackgroundCss}
          handleItemBackground={handleItemBackground}
          handleAllBgSettings={handleAllBgSettings}
          handleItemBgSettings={handleItemBgSettings}
          setLibFooterEl={setLibFooterEl}
        />

        {/* ---------- PANEL 2: SCHEDULE + SLIDES ---------- */}
        <SchedulePanel
          schedRef={schedRef}
          panelVis={panelVis}
          scheduleItems={scheduleItems}
          setLineupsOpen={setLineupsOpen}
          setScheduleItems={setScheduleItems}
          songEdit={songEdit}
          handleSongEditSave={handleSongEditSave}
          setSongEdit={setSongEdit}
          lineupsOpen={lineupsOpen}
          auth={auth}
          liveState={liveState}
          openLineup={openLineup}
          slideEdit={slideEdit}
          setSlideEdit={setSlideEdit}
          saveSlideEdit={saveSlideEdit}
          lookFor={lookFor}
          saveItemLook={saveItemLook}
          songEditNotice={songEditNotice}
          schedListRef={schedListRef}
          layout={layout}
          selectedScheduleIndex={selectedScheduleIndex}
          typeIcon={typeIcon}
          setSelectedScheduleIndex={setSelectedScheduleIndex}
          setSelectedSlideIndex={setSelectedSlideIndex}
          goLiveAt={goLiveAt}
          cleanTitle={cleanTitle}
          openSongEdit={openSongEdit}
          handleMoveScheduleItem={handleMoveScheduleItem}
          handleReorderScheduleItem={handleReorderScheduleItem}
          handleDeleteScheduleItem={handleDeleteScheduleItem}
          startSchedList={startSchedList}
          moveSchedList={moveSchedList}
          setLayout={setLayout}
          currentScheduleItem={currentScheduleItem}
          previewHasText={previewHasText}
          previewIdx={previewIdx}
          previewFit={previewFit}
          currentPreviewSlide={currentPreviewSlide}
          quickSplit={quickSplit}
          fitNote={fitNote}
          styleFor={styleFor}
          previewScale={previewScale}
          handleSlideScale={handleSlideScale}
          openSlideEdit={openSlideEdit}
          selectedSlideIndex={selectedSlideIndex}
        />

        {/* ---------- PANEL 3: OUTPUT ---------- */}
        {/* 2026-10-29 (Jarvis): setup tools (projector / phone / text style) moved into a compact
            toolbar with popovers, so Preview + Live + GO LIVE stay on screen. Preview | Live sit
            side by side when the column is wide enough (like EasyWorship / ProPresenter). */}
        <section ref={outRef} className={`${panelVis("live")} sim-card @container/out relative min-h-0 flex-col overflow-hidden`} aria-label="Output">
          <div className="flex h-11 shrink-0 items-center gap-1 border-b border-line px-3 lg:h-16 lg:border-0 lg:px-5 lg:pt-1">
            {/* 2026-11-07: label hidden on narrow columns so the 4th tool (Theme) + Main/Foldback/NDI still fit */}
            <span className="section-title mr-2 hidden @[26rem]/out:inline">Output</span>
            {([
              ["projector", "Projector output", "Projector", MonitorUp, outputCount > 0 || stageCount > 0],
              ["phone", "Phone remote", "Phone", Smartphone, remote.phones > 0],
              ["style", "Text style", "Text", TypeIcon, false],
              // 2026-11-07: presentation themes (text style + background in one click)
              ["theme", "Presentation themes", "Theme", SwatchBook, false],
            ] as const).map(([id, label, short, Icon, on]) => (
              <button
                key={id}
                onClick={() => setTool((t) => (t === id ? null : id))}
                aria-label={label}
                aria-expanded={tool === id}
                title={id === "style" ? `Text style — ${globalStyle.fontFamily} · ${Math.round(globalStyle.scale * 100)}%${currentScheduleItem?.textStyle ? " (the item has its own style)" : ""}` : label}
                className={`btn btn-ghost relative h-8 px-2 ${tool === id ? "bg-surface-3 text-fg" : "text-fg-muted"}`}
              >
                <Icon className="h-4 w-4" />
                <span className="hidden @[34rem]/out:inline">{short}</span>
                {id === "style" && (
                  <span className="sr-only" data-testid="ts-summary">
                    {globalStyle.fontFamily} · {Math.round(globalStyle.scale * 100)}%{currentScheduleItem?.textStyle ? " · the item has its own style" : ""}
                  </span>
                )}
                {on && <span className="absolute right-1 top-1 h-1.5 w-1.5 rounded-full bg-ok" aria-hidden />}
              </button>
            ))}
            <div className="seg ml-auto" role="tablist" aria-label="Output screen">
              {([
                ["main", "Main"],
                ["foldback", "Foldback"],
                ["ndi", "NDI"],
              ] as const).map(([id, text]) => (
                <button key={id} role="tab" aria-selected={previewOutputMode === id} onClick={() => setPreviewOutputMode(id)} className="seg-item h-6 px-2">
                  {text}
                </button>
              ))}
            </div>
          </div>

          <div className="min-h-0 flex-1 space-y-3 overflow-y-auto p-3 lg:space-y-4 lg:px-5 lg:pb-5 lg:pt-0.5">
            {/* Preview | Live — side by side when wide, Live first when narrow */}
            <div className="grid gap-3 @[40rem]/out:grid-cols-[minmax(0,1fr)_minmax(0,1.35fr)] @[40rem]/out:items-end">
              {/* 2026-11-16 (Sanctuary): narrow column = small Preview thumbnail with "Next up" beside it (mockup) */}
              <div className="order-2 flex items-center gap-3.5 @[40rem]/out:order-1 @[40rem]/out:flex-col-reverse @[40rem]/out:items-stretch @[40rem]/out:gap-2">
                <div className="w-[38%] max-w-48 shrink-0 overflow-hidden rounded-md ring-1 ring-accent/60 @[40rem]/out:w-auto @[40rem]/out:max-w-none" data-testid="preview-screen">
                  <SlideScreen slide={currentPreviewSlide} background={currentScheduleItem?.background} textScale={BASE_TEXT_SCALE} textStyle={styleFor(currentScheduleItem)} bgSettings={currentScheduleItem?.bgSettings} bgVideoId={videoOf(currentScheduleItem, currentPreviewSlide)} ariaHidden />
                </div>
                <div className="min-w-0 @[40rem]/out:flex @[40rem]/out:items-baseline @[40rem]/out:gap-2">
                  <div className="eyebrow tracking-[0.14em] text-accent-text">Preview · next up</div>
                  {currentPreviewSlide?.label && <div className="mt-1 truncate text-sm text-fg @[40rem]/out:mt-0 @[40rem]/out:text-xs @[40rem]/out:text-fg-muted">{cleanTitle(currentPreviewSlide.label)}</div>}
                </div>
              </div>
              <div className="order-1 @[40rem]/out:order-2">
  {/* LIVE screen */}
              <div>
                {/* 2026-11-16 (Sanctuary): the status sits on the screen ("● ON AIR") like the mockup, not in a row above it */}
                <div className={`relative overflow-hidden rounded-lg ${liveOnAir ? "live-frame" : "ring-1 ring-line"}`} data-testid="live-monitor">
                  {/* 2026-11-16: the output name is written beside the status again (it was only a tooltip that never showed) */}
                  <div className="pointer-events-none absolute left-2.5 right-2.5 top-2.5 z-10 flex items-center gap-1.5">
                  <span
                    className={`inline-flex shrink-0 items-center gap-1.5 rounded-md px-2 py-1 text-[11px] font-bold uppercase leading-none tracking-[0.08em] ${
                      liveOnAir ? "bg-live text-white" : "bg-black/60 text-zinc-200"
                    }`}
                    data-testid="live-status"
                  >
                    <span className="relative flex h-1.5 w-1.5">
                      {liveOnAir && <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-white opacity-70" />}
                      <span className={`relative inline-flex h-1.5 w-1.5 rounded-full ${liveOnAir ? "bg-white" : "bg-zinc-400"}`} />
                    </span>
                    {liveState.isLive ? liveStateLabel : "Standby"}
                  </span>
                  <span className="truncate rounded-md bg-black/60 px-2 py-1 text-[11px] font-medium leading-none text-zinc-200" data-testid="live-output-label">
                    {previewOutputMode === "main" ? "Main projector" : previewOutputMode === "foldback" ? "Stage monitor" : "OBS stream (NDI)"}
                  </span>
                  </div>
                  {/* MAIN — same component as the projector window (2026-10-28) */}
                  {previewOutputMode === "main" && <LiveMainScreen liveState={shownLive} operator />}

                  {/* FOLDBACK — 2026-11-15 (Mira): the real Stage screen (same component as the TV), plus the DRAFT announcement */}
                  {previewOutputMode === "foldback" && (
                    <div className="relative aspect-video w-full" data-testid="stage-preview">
                      <StageView state={liveState} prefs={stagePrefs} clock={simulatedTime.slice(0, 5)} draft={stageMsgInput} />
                    </div>
                  )}

                  {/* NDI lower third */}
                  {previewOutputMode === "ndi" && (
                    <div
                      className="relative flex aspect-video w-full flex-col justify-end p-[2.5cqw] [container-type:inline-size]"
                      style={{ background: "repeating-conic-gradient(#1f1f23 0% 25%, #17171a 0% 50%) 50% / 24px 24px" }}
                    >
                      <span className="absolute left-2 top-2 inline-flex items-center gap-1 rounded bg-black/60 px-1.5 py-0.5 text-xs text-zinc-300">
                        <Radio className="h-3 w-3" /> Transparent (alpha)
                      </span>
                      {!liveState.isBlackout && !liveState.isLogo && !liveState.isClearText && liveState.currentSlideText && (
                        <div className="mx-auto w-full max-w-[90%] rounded-[1cqw] border border-white/10 bg-black/85 px-[3cqw] py-[2cqw] text-left">
                          <div className="text-[2.4cqw] font-semibold uppercase tracking-wider text-sky-400">{liveState.currentSlideLabel}</div>
                          <p className="whitespace-pre-line text-[3.2cqw] font-semibold leading-tight text-white line-clamp-3">{liveState.currentSlideText}</p>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              </div>
              </div>
            </div>

            {/* GO LIVE + Black / Clear / Logo in one row */}
            <div className="go-row grid grid-cols-[minmax(0,2.2fr)_repeat(3,minmax(0,1fr))_auto] gap-1.5 lg:gap-2">
              <button onClick={handleGoLive} className="btn btn-live btn-lg h-12 w-full">
                <Play className="h-4 w-4 fill-current" />
                GO LIVE
                <span className="ml-1 hidden h-5 items-center rounded border border-white/25 bg-white/15 px-1 font-mono text-xs font-normal leading-none @[26rem]/out:inline-flex">PgDn</span>
              </button>
              <button
                onClick={handleToggleBlack}
                aria-pressed={liveState.isBlackout}
                className={`btn h-12 flex-col gap-0.5 ${liveState.isBlackout ? "bg-fg text-canvas" : "btn-secondary"}`}
              >
                Black <span className="font-mono text-xs opacity-70">Ctrl B</span>
              </button>
              <button
                onClick={handleToggleClear}
                aria-pressed={liveState.isClearText}
                className={`btn h-12 flex-col gap-0.5 ${liveState.isClearText ? "bg-warn-soft text-warn-text ring-1 ring-warn/60" : "btn-secondary"}`}
              >
                Clear <span className="font-mono text-xs opacity-70">Ctrl C</span>
              </button>
              <button
                onClick={handleToggleLogo}
                aria-pressed={liveState.isLogo}
                className={`btn h-12 flex-col gap-0.5 ${liveState.isLogo ? "bg-accent-soft text-accent-text ring-1 ring-accent/60" : "btn-secondary"}`}
              >
                Logo <span className="font-mono text-xs opacity-70">Ctrl L</span>
              </button>
              {/* 2026-11-06: Logo settings (picture / video / title) */}
              <button
                onClick={() => setLogoOpen(true)}
                className={`btn btn-secondary h-12 w-10 px-0 ${logo.logoCustom ? "text-accent-text" : ""}`}
                title="Logo settings: picture / video / title"
                aria-label="Logo settings"
                data-testid="logo-settings"
              >
                <Settings2 className="h-4 w-4" />
              </button>
            </div>
            {logoOpen && <LogoSettingsModal liveState={liveState} onClose={() => setLogoOpen(false)} />}

            {/* 2026-10-29: tool panel (projector / phone / text style) — below the controls so Live stays visible */}
              {tool && (
                <OutputTools
                  popoverRef={popoverRef}
                  tool={tool}
                  setTool={setTool}
                  handleOpenOutput={handleOpenOutput}
                  handleCloseOutput={handleCloseOutput}
                  outputCount={outputCount}
                  stageCount={stageCount}
                  handleListScreens={handleListScreens}
                  screens={screens}
                  setScreens={setScreens}
                  outputNotice={outputNotice}
                  remote={remote}
                  auth={auth}
                  shownLive={shownLive}
                  themeStore={themeStore}
                  currentScheduleItem={currentScheduleItem}
                  cleanTitle={cleanTitle}
                  handleApplyTheme={handleApplyTheme}
                  handleSaveTheme={handleSaveTheme}
                  handleRenameTheme={handleRenameTheme}
                  handleDeleteTheme={handleDeleteTheme}
                  canUndoTheme={canUndoTheme}
                  handleUndoTheme={handleUndoTheme}
                  styleTarget={styleTarget}
                  setStyleTarget={setStyleTarget}
                  globalStyle={globalStyle}
                  handleGlobalStyle={handleGlobalStyle}
                  fitNote={fitNote}
                  handleItemStyle={handleItemStyle}
                />
              )}

            {/* 2026-11-16 (Sanctuary): Nursery + Stage as two slim bars like the mockup's stage bar (icon · input · button).
                Labels became placeholders; the Stage presets + blink switch show only while its bar is in use. */}
            <StageBar
              customAlertInput={customAlertInput}
              setCustomAlertInput={setCustomAlertInput}
              liveState={liveState}
              handleSendNurseryAlert={handleSendNurseryAlert}
              stageMsgInput={stageMsgInput}
              setStageMsgInput={setStageMsgInput}
              setPreviewOutputMode={setPreviewOutputMode}
              sendStageMessage={sendStageMessage}
              stageMsgBlink={stageMsgBlink}
              hideStageMessage={hideStageMessage}
              toggleStageBlink={toggleStageBlink}
              stageCount={stageCount}
            />
          </div>
        </section>
      </div>
    </div>
  );
};
