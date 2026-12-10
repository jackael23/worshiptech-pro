// 2026-12-02 (Jarvis): moved verbatim from RemoteControl.tsx (review #10: split the big file). No behavior change.
import React from "react";
import { AlertTriangle, ChevronLeft, ChevronRight, ChevronsLeft, ChevronsRight, Minus, Play, Plus } from "lucide-react";
import { LiveMainScreen } from "../LiveScreen";
import { SlideScreen } from "../SlideScreen";
import { BASE_TEXT_SCALE, fitSlide } from "../../lib/textFit";
import { SCALE_MAX, SCALE_MIN } from "../../lib/textStyle";
import type { TabProps } from "./shared";

/**
 * 2026-12-08 (Mira): text size of ONE slide from the phone (Jack: "hindi ko ma-adjust yung text").
 * Same as the laptop's − / % / + beside the Slides header: the slide on air, else the laptop's selected
 * slide. A linked My Song keeps the size on the song (laptop's handleSlideScale), so it stays next time.
 */
const SlideSizeBar: React.FC<TabProps> = ({ snap, cmd, disabled }) => {
  const { live } = snap;
  const onAir = live.isLive && snap.schedule.some((i) => i.id === live.activeScheduleItemId);
  const item = snap.schedule.find((i) => i.id === (onAir ? live.activeScheduleItemId : snap.selected.itemId));
  const idx = onAir ? live.activeSlideIndex : snap.selected.slide;
  const slide = item?.slides[idx];
  if (!item || !slide || slide.hasImage || !slide.text.trim()) return null;
  const size = slide.size ?? 1;
  const set = (v: number) => cmd({ type: "slide-size", itemId: item.id, slide: idx, scale: Math.round(Math.min(SCALE_MAX, Math.max(SCALE_MIN, v)) * 100) / 100 });
  // auto-fit of the slide on air (the full text + style travel in the live state); same rule as the laptop's badge
  const st = onAir && live.textStyle && live.currentSlideText && !live.currentSlideImage ? live.textStyle : null;
  const fit = st ? fitSlide(live.currentSlideText, BASE_TEXT_SCALE, st) : null;
  const note = !fit
    ? null
    : fit.overflow
      ? "Hindi kasya kahit pinakamaliit — hatiin ang slide (Schedule → ✏️)."
      : fit.ratio < 0.98 && st!.scale * size > 1
        ? `Pinaliit ng auto-fit sa ${Math.round(fit.ratio * 100)}% — hindi na lalaki kahit pindutin ang +.`
        : null;
  return (
    <div className="rounded-lg border border-line bg-surface-2 p-2" data-testid="remote-size">
      <div className="flex items-center gap-2">
        <div className="min-w-0 flex-1 text-xs">
          <div className="eyebrow">Laki ng text</div>
          <div className="truncate text-fg-muted">
            {onAir ? "LIVE" : "Preview"} · {slide.label || `Slide ${idx + 1}`}
          </div>
        </div>
        <button disabled={disabled || size <= SCALE_MIN} onClick={() => set(size - 0.1)} className="btn btn-secondary btn-icon h-11 w-11 rounded-md" aria-label="Liitan ang text ng slide na ito" data-testid="remote-size-minus">
          <Minus className="h-5 w-5" />
        </button>
        <button
          disabled={disabled || size === 1}
          onClick={() => set(1)}
          className={`btn h-11 min-w-16 rounded-md px-2 font-mono text-sm tabular-nums ${size !== 1 ? "bg-accent-soft text-accent-text ring-1 ring-accent/60" : "btn-ghost text-fg-muted"}`}
          aria-label={size !== 1 ? `Laki ${Math.round(size * 100)}% — pindutin para ibalik sa 100%` : "Laki 100%"}
          data-testid="remote-size-value"
        >
          {Math.round(size * 100)}%
        </button>
        <button disabled={disabled || size >= SCALE_MAX} onClick={() => set(size + 0.1)} className="btn btn-secondary btn-icon h-11 w-11 rounded-md" aria-label="Lakihan ang text ng slide na ito" data-testid="remote-size-plus">
          <Plus className="h-5 w-5" />
        </button>
      </div>
      {note && (
        <p className="mt-1.5 flex items-start gap-1.5 text-xs text-warn-text" data-testid="remote-size-note">
          <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
          {note}
        </p>
      )}
    </div>
  );
};

export const LiveTab: React.FC<TabProps> = ({ snap, cmd, disabled }) => {
  const { live, next } = snap;
  const selItem = snap.schedule.find((i) => i.id === snap.selected.itemId);
  const selSlide = selItem?.slides[snap.selected.slide];
  const onAir = live.isLive && !live.isBlackout;
  // 2026-11-05: song before / after the item on air (or the laptop's selected item when nothing is on air)
  const baseIdx = snap.schedule.findIndex((i) => i.id === (live.activeScheduleItemId || snap.selected.itemId));
  const prevSong = baseIdx > 0 ? snap.schedule[baseIdx - 1] : undefined;
  const nextSong = baseIdx >= 0 ? snap.schedule[baseIdx + 1] : snap.schedule[0];
  const goSong = (item?: { id: string; slides: unknown[] }) => item && item.slides.length > 0 && cmd({ type: "live", itemId: item.id, slide: 0 });
  // 2026-11-08: item whose slides are shown for jumping (on air, else the laptop's selected item)
  const jumpOnAir = !!(live.isLive && live.activeScheduleItemId && snap.schedule.some((i) => i.id === live.activeScheduleItemId));
  const jumpItem = snap.schedule.find((i) => i.id === (jumpOnAir ? live.activeScheduleItemId : snap.selected.itemId));
  return (
    <div className="mx-auto max-w-xl space-y-3 p-3">
      {/* 2026-11-16 (Sanctuary): coral gradient frame while on air; the state sits in the top bar's pill */}
      <div className={`rounded-lg p-[3px] ${onAir ? "remote-live-frame" : "bg-line"}`}>
        <div className="overflow-hidden rounded-md" data-testid="remote-live" aria-label={`LIVE: ${live.currentSlideLabel || "—"}`}>
          <LiveMainScreen liveState={live} operator fade={false} playVideo={false} />
        </div>
      </div>

      <div className="flex items-center gap-3 rounded-lg border border-line bg-surface-2 p-3">
        <div className="w-24 shrink-0 overflow-hidden rounded-md ring-1 ring-line">
          {next ? <SlideScreen slide={next} background={next.background} textScale={6} textStyle={next.textStyle} bgSettings={next.bgSettings} ariaHidden /> : <div className="grid aspect-video place-items-center bg-surface-2 text-xs text-fg-subtle">Wala na</div>}
        </div>
        <div className="min-w-0 text-xs">
          <div className="eyebrow mb-0.5 tracking-[0.14em] text-accent-text">Next</div>
          <div className="truncate text-sm text-fg">{next ? next.label : "(dulo ng item)"}</div>
          <div className="line-clamp-2 text-fg-muted">{next?.text.split("\n")[0]}</div>
        </div>
      </div>

      <div className="grid grid-cols-2 gap-2">
        <button disabled={disabled} onClick={() => cmd({ type: "prev" })} className="btn btn-secondary h-16 rounded-lg text-[15px] font-semibold" aria-label="Previous slide">
          <ChevronLeft className="h-5 w-5" /> Prev
        </button>
        <button disabled={disabled} onClick={() => cmd({ type: "next" })} className="btn btn-secondary h-16 rounded-lg text-[15px] font-semibold" aria-label="Next slide">
          Next <ChevronRight className="h-5 w-5" />
        </button>
      </div>

      <button disabled={disabled} onClick={() => cmd({ type: "golive" })} className="btn btn-live h-16 w-full rounded-lg text-base tracking-[0.04em]" aria-label="Go live with the laptop preview">
        {/* 2026-11-15: coral like the laptop's GO LIVE (Sanctuary look) */}
        <Play className="h-4 w-4 fill-current" />
        GO LIVE
        <span className="min-w-0 truncate text-sm font-normal tracking-normal text-white/85">· {selSlide ? `${selItem?.title} — ${selSlide.label}` : "preview"}</span>
      </button>

      <div className="grid grid-cols-3 gap-2">
        <button
          disabled={disabled}
          onClick={() => cmd({ type: "black" })}
          aria-pressed={live.isBlackout}
          className={`btn h-12 rounded-md text-sm ${live.isBlackout ? "bg-fg text-canvas" : "btn-secondary"}`}
        >
          Black
        </button>
        <button
          disabled={disabled}
          onClick={() => cmd({ type: "clear" })}
          aria-pressed={live.isClearText}
          className={`btn h-12 rounded-md text-sm ${live.isClearText ? "bg-warn-soft text-warn-text ring-1 ring-warn/60" : "btn-secondary"}`}
        >
          Clear
        </button>
        <button
          disabled={disabled}
          onClick={() => cmd({ type: "logo" })}
          aria-pressed={live.isLogo}
          className={`btn h-12 rounded-md text-sm ${live.isLogo ? "bg-accent-soft text-accent-text ring-1 ring-accent/60" : "btn-secondary"}`}
        >
          Logo
        </button>
      </div>

      {/* 2026-12-08 (Mira): text size — under Black / Clear / Logo, so GO LIVE stays reachable without scrolling */}
      <SlideSizeBar snap={snap} cmd={cmd} disabled={disabled} />

      {/* 2026-11-16: below the main controls now, so GO LIVE is reachable without scrolling */}
      {/* 2026-11-08 (Mira): all slides of the item on air (or the laptop's selected item) — one tap = LIVE,
          to jump e.g. from the Chorus back to Verse 1 */}
      {jumpItem && jumpItem.slides.length > 0 && (
        <div data-testid="remote-jump">
          <div className="mb-1.5 flex items-center gap-2 text-xs">
            <span className="eyebrow">Slides</span>
            <span className="min-w-0 truncate text-fg-muted">{jumpItem.title}</span>
          </div>
          <div className="grid grid-cols-2 gap-1.5">
            {jumpItem.slides.map((s, i) => {
              const isLive = jumpOnAir && live.activeSlideIndex === i;
              return (
                <button
                  key={i}
                  disabled={disabled}
                  onClick={() => !isLive && cmd({ type: "live", itemId: jumpItem.id, slide: i })}
                  aria-current={isLive ? "true" : undefined}
                  aria-label={`LIVE: ${s.label}`}
                  className={`min-h-[56px] min-w-0 rounded-lg border px-2.5 py-1.5 text-left touch-manipulation ${isLive ? "border-live bg-live-soft" : "border-line bg-surface active:bg-surface-2"}`}
                  data-testid={`remote-jump-${i}`}
                >
                  <span className="flex items-center gap-1.5 text-xs">
                    <span className="font-mono text-fg-subtle">{i + 1}</span>
                    <span className={`truncate ${isLive ? "font-semibold text-live-text" : "font-medium text-fg"}`}>{s.label}</span>
                    {isLive && <span className="badge badge-live ml-auto px-1 py-0 leading-4">LIVE</span>}
                  </span>
                  <span className="mt-0.5 line-clamp-2 text-xs text-fg-muted">{s.text.split("\n")[0] || (s.hasImage ? "(larawan)" : "")}</span>
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* 2026-11-05: change song from here (first slide of the item before / after) */}
      <div className="grid grid-cols-2 gap-2">
        <button
          disabled={disabled || !prevSong}
          onClick={() => goSong(prevSong)}
          className="btn btn-secondary h-14 min-w-0 justify-start rounded-xl px-3 text-left"
          aria-label={prevSong ? `Prev song: ${prevSong.title}` : "Prev song (wala na)"}
          data-testid="remote-prev-song"
        >
          <ChevronsLeft className="h-5 w-5 shrink-0" />
          <span className="min-w-0">
            <span className="block text-xs text-fg-muted">Prev song</span>
            <span className="block truncate text-sm">{prevSong ? prevSong.title : "—"}</span>
          </span>
        </button>
        <button
          disabled={disabled || !nextSong}
          onClick={() => goSong(nextSong)}
          className="btn btn-secondary h-14 min-w-0 justify-end rounded-xl px-3 text-right"
          aria-label={nextSong ? `Next song: ${nextSong.title}` : "Next song (wala na)"}
          data-testid="remote-next-song"
        >
          <span className="min-w-0">
            <span className="block text-xs text-fg-muted">Next song</span>
            <span className="block truncate text-sm">{nextSong ? nextSong.title : "—"}</span>
          </span>
          <ChevronsRight className="h-5 w-5 shrink-0" />
        </button>
      </div>
    </div>
  );
};
