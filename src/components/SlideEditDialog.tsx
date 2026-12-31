/**
 * 2026-11-25 (Jarvis): edit ONE slide from the Slides panel (✏️ on a slide, or F2).
 * Enter = new line; a blank line (Enter twice) = a new slide. "Hatiin dito" splits at the cursor,
 * "Hatiin sa 2" in the middle. Ctrl+Enter = Save, Esc = Cancel. See lib/slideEdit.ts.
 * 2026-12-13 (Mira): + "Itsura" tab (when `look` is given) — the item's background (built-in or a Media
 * picture / video) and its own text style (font, size, color…). It is for the WHOLE item (every slide),
 * same as Media → "Itong item" and Text → "Itong item". Nothing changes until Save.
 */
import React, { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Ban, Check, RotateCcw, Scissors, SplitSquareVertical, X } from "lucide-react";
import { canSplit, cleanBlock, countPieces, splitAt, splitInHalf } from "../lib/slideEdit";
import { COMMENT_RE, hasChords as lineHasChords, stripChords } from "../lib/chords";
import type { TextStyle } from "../types";
import type { RemoteBackground } from "../lib/remoteLink";
import { resolveTextStyle } from "../lib/textStyle";
import { SlideScreen } from "./SlideScreen";
import { TextStyleEditor } from "./TextStyleEditor";

/** 2026-12-13 (Mira): what the Itsura tab starts with. */
export interface SlideLook {
  /** Backgrounds to pick from (built-in + Media uploads, small pictures). null = still loading. */
  backgrounds: RemoteBackground[] | null;
  /** Id of the item's background when it is one of the list; null = none (or one not in the list). */
  bg: string | null;
  /** CSS of the item's background now (for the preview when it is not one of the list). */
  currentCss?: string;
  /** The item's own text style; null = it uses the Global one. */
  style: TextStyle | null;
  globalStyle: TextStyle;
}
/** A missing field = unchanged. bg null = no background; style null = back to Global. */
export interface SlideLookChange {
  bg?: string | null;
  style?: TextStyle | null;
}

interface Props {
  /** e.g. "Slide 3 · Chorus" */
  title: string;
  initial: string;
  /** song = saved on the My Song (all copies follow); item = this schedule item only */
  savesTo: "song" | "item";
  hasChords?: boolean;
  onSave: (block: string) => void;
  onClose: () => void;
  /** 2026-12-13: shows the Itsura tab */
  look?: SlideLook;
  onSaveLook?: (change: SlideLookChange) => void;
  /** 2026-12-13: the slide's words as shown on screen (no chords), for the Itsura preview */
  previewText?: string;
}

const bgCss = (b: RemoteBackground | undefined) => (b ? b.css || (b.thumb ? `url("${b.thumb}") center / cover no-repeat` : undefined) : undefined);

export const SlideEditDialog: React.FC<Props> = ({ title, initial, savesTo, hasChords, onSave, onClose, look, onSaveLook, previewText }) => {
  const [text, setText] = useState(initial);
  const [tab, setTab] = useState<"text" | "look">("text");
  const [bg, setBg] = useState<string | null>(look?.bg ?? null);
  const [style, setStyle] = useState<TextStyle | null>(look?.style ?? null);
  const ref = useRef<HTMLTextAreaElement | null>(null);
  useEffect(() => {
    const t = ref.current;
    if (!t) return;
    t.focus();
    t.setSelectionRange(t.value.length, t.value.length);
  }, []);
  const pieces = countPieces(text);
  const changed = cleanBlock(text) !== cleanBlock(initial);
  const bgChanged = !!look && bg !== look.bg;
  const styleChanged = !!look && JSON.stringify(style) !== JSON.stringify(look.style);
  const save = () => {
    if (pieces === 0) return;
    if (look && onSaveLook && (bgChanged || styleChanged)) onSaveLook({ ...(bgChanged ? { bg } : {}), ...(styleChanged ? { style } : {}) });
    if (changed) onSave(text);
    else onClose();
  };
  const hereSplit = () => {
    const t = ref.current;
    const next = splitAt(text, t ? t.selectionStart : text.length);
    setText(next);
    requestAnimationFrame(() => ref.current?.focus());
  };

  // ---- Itsura preview: picked background + the style the screens will use ----
  const picked = look?.backgrounds?.find((b) => b.id === bg);
  const previewBg = bg === null ? (look?.bg === null && !bgChanged ? look?.currentCss : undefined) : bgCss(picked) || (!bgChanged ? look?.currentCss : undefined);
  const shownStyle = look ? resolveTextStyle(look.globalStyle, style) : undefined;
  // the laptop gives the slide's words; the phone's copy is cut short, so it uses the edit box (chords / comments removed)
  const sample =
    previewText ||
    text
      .split(/\n\s*\n/)[0]
      .split("\n")
      .filter((l) => !COMMENT_RE.test(l.trim()))
      .map((l) => (lineHasChords(l) ? stripChords(l) : l))
      .filter((l) => l.trim())
      .join("\n");
  const uploads = look?.backgrounds?.filter((b) => b.kind !== "built-in") ?? [];
  const builtIn = look?.backgrounds?.filter((b) => b.kind === "built-in") ?? [];
  const tile = (b: RemoteBackground) => {
    const sel = bg === b.id;
    return (
      <button
        key={b.id}
        type="button"
        onClick={() => setBg(b.id)}
        aria-pressed={sel}
        aria-label={`Background: ${b.name}${b.kind === "video" ? " (video)" : ""}`}
        title={b.name}
        className={`relative overflow-hidden rounded-md border text-left ${sel ? "border-accent ring-2 ring-accent/50" : "border-line hover:border-line-strong"}`}
        data-look-bg={b.id}
      >
        <div className="aspect-video bg-black" style={b.css ? { background: b.css } : undefined}>
          {b.thumb && <img src={b.thumb} alt="" className="h-full w-full object-cover" draggable={false} />}
        </div>
        {b.kind === "video" && <span className="absolute left-1 top-1 rounded bg-black/70 px-1 font-mono text-[10px] text-white">VIDEO</span>}
        {sel && (
          <span className="absolute right-1 top-1 grid h-5 w-5 place-items-center rounded-full bg-accent text-on-accent">
            <Check className="h-3 w-3" />
          </span>
        )}
      </button>
    );
  };

  return createPortal(
    <div className="wtp-modal fixed inset-0 z-[70] flex items-end justify-center sm:items-center" role="dialog" aria-modal="true" aria-label={`Edit slide — ${title}`}>
      <div className="absolute inset-0 bg-black/60 backdrop-blur-[2px]" onClick={onClose} />
      <div
        className="relative flex max-h-[92dvh] w-full flex-col rounded-t-xl border border-line bg-surface shadow-lg sm:w-[92vw] sm:max-w-xl sm:rounded-xl"
        onKeyDown={(e) => {
          if (e.key === "Escape") {
            e.preventDefault();
            onClose();
          } else if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) {
            e.preventDefault();
            save();
          }
        }}
        data-testid="slide-edit"
      >
        <div className="flex items-center justify-between border-b border-line px-4 py-3">
          <h3 className="truncate text-base font-bold text-fg">Edit slide · {title}</h3>
          <button type="button" onClick={onClose} className="-mr-2 rounded-lg p-2 text-fg-subtle hover:bg-surface-3" aria-label="Close">
            <X className="h-5 w-5" />
          </button>
        </div>
        {look && (
          <div className="px-4 pt-3">
            <div className="seg grid w-full grid-cols-2" role="tablist" aria-label="Ano ang ie-edit">
              <button type="button" role="tab" aria-selected={tab === "text"} onClick={() => setTab("text")} className="seg-item" data-testid="slide-edit-tab-text">
                Text
              </button>
              <button type="button" role="tab" aria-selected={tab === "look"} onClick={() => setTab("look")} className="seg-item" data-testid="slide-edit-tab-look">
                Itsura{bgChanged || styleChanged ? " •" : ""}
              </button>
            </div>
          </div>
        )}
        <div className="min-h-0 flex-1 overflow-y-auto">
          {/* text tab stays mounted (hidden) so the cursor / undo history of the box survive a tab switch */}
          <div className={`space-y-2 p-4 ${tab === "text" ? "" : "hidden"}`}>
            <p className="text-xs text-fg-subtle">
              <b className="text-fg-muted">Enter</b> = bagong linya · <b className="text-fg-muted">blankong linya</b> (Enter nang 2 beses) = bagong slide.{" "}
              {savesTo === "song" ? "Mase-save sa kanta (My Songs): susunod ang lahat ng kopya at ang Live." : "Para sa schedule item na ito lang."}
              {hasChords ? " May chords: huwag burahin ang [G] para tama pa rin sa Stage screen." : ""}
            </p>
            <textarea
              ref={ref}
              value={text}
              onChange={(e) => setText(e.target.value)}
              rows={9}
              spellCheck={false}
              aria-label="Text ng slide"
              className="input min-h-48 w-full resize-y py-2 font-mono text-sm leading-relaxed"
              data-testid="slide-edit-text"
            />
            <div className="flex flex-wrap items-center gap-1.5">
              <button type="button" onClick={hereSplit} className="btn btn-secondary btn-sm" title="Bagong slide simula sa cursor" data-testid="slide-split-here">
                <Scissors className="h-3.5 w-3.5" /> Hatiin dito
              </button>
              <button type="button" onClick={() => setText(splitInHalf(text))} disabled={!canSplit(text)} className="btn btn-secondary btn-sm" title="Hatiin sa gitna" data-testid="slide-split-half">
                <SplitSquareVertical className="h-3.5 w-3.5" /> Hatiin sa 2
              </button>
              <span className={`ml-auto text-xs ${pieces === 0 ? "text-warn" : "text-fg-muted"}`} role="status" data-testid="slide-edit-count">
                {pieces === 0 ? "Walang text — hindi mase-save" : pieces === 1 ? "1 slide" : `Magiging ${pieces} slides`}
              </span>
            </div>
          </div>

          {look && tab === "look" && (
            <div className="space-y-4 p-4" data-testid="slide-edit-look">
              {/* stays at the top while the background / text controls scroll under it */}
              <div className="sticky -top-4 z-10 -mx-4 -mt-4 bg-surface px-4 pb-2 pt-4">
                <div className="mx-auto max-w-72 overflow-hidden rounded-md ring-1 ring-line" data-testid="slide-look-preview">
                  <SlideScreen slide={{ text: sample }} background={previewBg} textStyle={shownStyle} ariaHidden />
                </div>
                <p className="mt-1.5 text-center text-xs text-fg-subtle">Para sa buong item (lahat ng slide). Lalabas sa projector pagka-Save.</p>
              </div>

              <section>
                <div className="eyebrow mb-1.5">Background</div>
                {!look.backgrounds ? (
                  <p className="text-xs text-fg-subtle">Kinukuha ang mga background…</p>
                ) : (
                  <div className="space-y-2">
                    <div className="grid grid-cols-3 gap-1.5 sm:grid-cols-4">
                      <button
                        type="button"
                        onClick={() => setBg(null)}
                        aria-pressed={bg === null}
                        className={`grid aspect-video place-items-center rounded-md border text-xs text-fg-muted ${bg === null ? "border-accent ring-2 ring-accent/50" : "border-line hover:border-line-strong"}`}
                        title={look.bg === null && look.currentCss ? "Walang babaguhin sa background" : "Walang background"}
                        data-look-bg="none"
                      >
                        <span className="flex flex-col items-center gap-0.5">
                          <Ban className="h-4 w-4" />
                          {look.bg === null && look.currentCss ? "Kasalukuyan" : "Wala"}
                        </span>
                      </button>
                      {uploads.map(tile)}
                    </div>
                    {uploads.length === 0 && <p className="text-xs text-fg-subtle">Wala pang upload. Mag-upload sa Library → Media.</p>}
                    <div className="grid grid-cols-4 gap-1.5 sm:grid-cols-6">{builtIn.map(tile)}</div>
                  </div>
                )}
              </section>

              <section>
                <div className="mb-1.5 flex items-center justify-between gap-2">
                  <span className="eyebrow">Text</span>
                  {style && (
                    <button type="button" onClick={() => setStyle(null)} className="btn btn-ghost btn-sm" data-testid="slide-look-global">
                      <RotateCcw className="h-3.5 w-3.5" /> Ibalik sa global
                    </button>
                  )}
                </div>
                {style ? (
                  <TextStyleEditor value={style} onChange={setStyle} />
                ) : (
                  <div className="space-y-2">
                    <p className="text-xs text-fg-subtle">Global na style ang gamit ng item na ito (Output → Text).</p>
                    <button type="button" onClick={() => setStyle({ ...look.globalStyle })} className="btn btn-secondary" data-testid="slide-look-own">
                      Baguhin ang font / kulay ng item na ito
                    </button>
                  </div>
                )}
              </section>
            </div>
          )}
        </div>
        <div className="flex justify-end gap-2 border-t border-line px-4 py-3">
          <button type="button" onClick={onClose} className="btn btn-ghost">
            Cancel
          </button>
          <button type="button" onClick={save} disabled={pieces === 0} className="btn btn-primary" title="Ctrl+Enter" data-testid="slide-edit-save">
            Save
          </button>
        </div>
      </div>
    </div>,
    document.body,
  );
};
