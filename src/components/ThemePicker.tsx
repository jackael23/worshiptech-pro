/**
 * 2026-11-07 (Mira): Presentation themes panel (Simulator ▸ Output toolbar ▸ Theme).
 *  One click = text style + background. Apply to "Itong item" or "Lahat ng schedule"
 *  (Lahat also becomes the default for new songs / verses). Custom themes: save the look of the
 *  selected item, rename, delete. "I-undo" brings back the schedule as it was before "Lahat".
 */
import React, { useState } from "react";
import { Check, Loader2, Pencil, Plus, Star, Trash2, Undo2 } from "lucide-react";
import type { ScheduleItem, SlideContent } from "../types";
import { SlideScreen } from "./SlideScreen";
import { useSongBackground } from "../lib/songBackground";
import { BUILT_IN_THEMES, MAX_CUSTOM_THEMES, PresentationTheme, ThemeStore, previewCss } from "../lib/presentationThemes";

export type ThemeScope = "item" | "all";

interface Props {
  store: ThemeStore;
  currentItem?: ScheduleItem;
  itemLabel: string;
  onApply: (theme: PresentationTheme, scope: ThemeScope) => Promise<string | null>;
  onSaveFromItem: (name: string) => void;
  onRename: (id: string, name: string) => void;
  onDelete: (id: string) => void;
  canUndo: boolean;
  onUndo: () => void;
}

const SAMPLE: SlideContent = { label: "Verse 1", text: "Amazing grace! How sweet the sound\nThat saved a wretch like me!" } as SlideContent;

const ThemePreview: React.FC<{ theme: PresentationTheme }> = ({ theme }) => {
  const media = useSongBackground(theme.background.kind === "media" ? theme.background.id : undefined);
  return (
    <SlideScreen
      slide={SAMPLE}
      background={previewCss(theme, media.css)}
      textScale={6}
      textStyle={{ ...theme.textStyle, forceColor: false }}
      bgSettings={theme.bgSettings}
      ariaHidden
    />
  );
};

export const ThemePicker: React.FC<Props> = ({ store, currentItem, itemLabel, onApply, onSaveFromItem, onRename, onDelete, canUndo, onUndo }) => {
  const [scope, setScope] = useState<ThemeScope>("item");
  const [busy, setBusy] = useState<string | null>(null);
  const [notice, setNotice] = useState<{ kind: "ok" | "warn"; text: string } | null>(null);
  const [naming, setNaming] = useState<string | null>(null); // new theme name being typed
  const [renaming, setRenaming] = useState<{ id: string; name: string } | null>(null);
  const [confirmDel, setConfirmDel] = useState<string | null>(null);

  const apply = async (t: PresentationTheme) => {
    if (scope === "item" && !currentItem) {
      setNotice({ kind: "warn", text: "Choose an item in the Schedule first." });
      return;
    }
    setBusy(t.id);
    setNotice(null);
    const err = await onApply(t, scope);
    setBusy(null);
    setNotice(err ? { kind: "warn", text: err } : { kind: "ok", text: scope === "all" ? `"${t.name}" — applied to the whole schedule, and now the default for new songs and verses.` : `"${t.name}" — applied to ${itemLabel || "item"}.` });
  };

  const card = (t: PresentationTheme) => {
    const isDefault = store.defaultId === t.id;
    return (
      <div key={t.id} className="min-w-0" data-theme-id={t.id}>
        <button
          type="button"
          onClick={() => void apply(t)}
          disabled={!!busy}
          aria-label={`Theme: ${t.name}`}
          className="group relative block w-full overflow-hidden rounded-md border border-line text-left hover:border-accent focus-visible:border-accent disabled:opacity-60"
        >
          <ThemePreview theme={t} />
          {busy === t.id && (
            <span className="absolute inset-0 grid place-items-center bg-black/50 text-white">
              <Loader2 className="h-5 w-5 animate-spin" />
            </span>
          )}
          {isDefault && (
            <span className="absolute left-1 top-1 inline-flex items-center gap-0.5 rounded bg-accent px-1 py-0.5 text-[11px] font-semibold text-on-accent">
              <Star className="h-2.5 w-2.5 fill-current" /> Default
            </span>
          )}
        </button>
        {renaming?.id === t.id ? (
          <form
            className="mt-1 flex gap-1"
            onSubmit={(e) => {
              e.preventDefault();
              if (renaming.name.trim()) onRename(t.id, renaming.name);
              setRenaming(null);
            }}
          >
            <input autoFocus value={renaming.name} maxLength={40} onChange={(e) => setRenaming({ id: t.id, name: e.target.value })} className="input h-8 text-xs" aria-label="New theme name" />
            <button type="submit" className="btn btn-primary btn-sm btn-icon" aria-label="Save the name">
              <Check className="h-3.5 w-3.5" />
            </button>
          </form>
        ) : confirmDel === t.id ? (
          <div className="mt-1 flex items-center gap-1 text-xs">
            <span className="min-w-0 flex-1 truncate text-fg-muted">Delete?</span>
            <button type="button" onClick={() => (onDelete(t.id), setConfirmDel(null))} className="btn btn-danger btn-sm">
              Yes
            </button>
            <button type="button" onClick={() => setConfirmDel(null)} className="btn btn-ghost btn-sm">
              No
            </button>
          </div>
        ) : (
          <div className="mt-1 flex items-center gap-1">
            <span className="min-w-0 flex-1 truncate text-xs text-fg">{t.name}</span>
            {!t.builtIn && (
              <>
                <button type="button" onClick={() => setRenaming({ id: t.id, name: t.name })} className="btn btn-ghost btn-sm btn-icon tap-target" aria-label={`Rename: ${t.name}`}>
                  <Pencil className="h-3.5 w-3.5" />
                </button>
                <button type="button" onClick={() => setConfirmDel(t.id)} className="btn btn-ghost btn-sm btn-icon tap-target" aria-label={`Delete: ${t.name}`}>
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </>
            )}
          </div>
        )}
      </div>
    );
  };

  return (
    <div className="space-y-3" data-testid="theme-picker">
      <div className="seg grid w-full grid-cols-2" role="tablist" aria-label="Apply the theme to">
        <button role="tab" aria-selected={scope === "item"} onClick={() => setScope("item")} className="seg-item min-w-0" title={itemLabel}>
          <span className="truncate">This item{itemLabel ? `: ${itemLabel}` : ""}</span>
        </button>
        <button role="tab" aria-selected={scope === "all"} onClick={() => setScope("all")} className="seg-item">
          Whole schedule
        </button>
      </div>
      <p className="text-xs text-fg-subtle">
        {scope === "item"
          ? "Click a theme: only this item's font, color, and background will change."
          : "Click a theme: the look of all items will change (even those with their own style), and it becomes the default for new songs and verses. PowerPoint slides keep their own background."}
      </p>

      {notice && (
        <div className={`${notice.kind === "ok" ? "notice-ok" : "notice-warn"} flex items-center justify-between gap-2`} role="status">
          <span>{notice.text}</span>
          {notice.kind === "ok" && canUndo && (
            <button type="button" onClick={() => (onUndo(), setNotice({ kind: "ok", text: "The previous look is back." }))} className="btn btn-secondary btn-sm shrink-0">
              <Undo2 className="h-3.5 w-3.5" />
              Undo
            </button>
          )}
        </div>
      )}

      <div>
        <div className="eyebrow mb-1.5">Built-in</div>
        <div className="grid grid-cols-2 gap-2 @[30rem]/out:grid-cols-3">{BUILT_IN_THEMES.map(card)}</div>
      </div>

      <div>
        <div className="mb-1.5 flex items-center justify-between gap-2">
          <div className="eyebrow">
            My themes <span className="font-mono font-normal normal-case tracking-normal">{store.custom.length}</span>
          </div>
          {naming === null && (
            <button
              type="button"
              onClick={() => setNaming(itemLabel ? `${itemLabel} look` : "My theme")}
              disabled={!currentItem || store.custom.length >= MAX_CUSTOM_THEMES}
              className="btn btn-secondary btn-sm tap-target"
              title={store.custom.length >= MAX_CUSTOM_THEMES ? `Max ${MAX_CUSTOM_THEMES} — delete one first` : "Save the font, color, and background of the selected item"}
            >
              <Plus className="h-3.5 w-3.5" />
              Save this item's look
            </button>
          )}
        </div>
        {naming !== null && (
          <form
            className="mb-2 flex gap-1.5"
            onSubmit={(e) => {
              e.preventDefault();
              onSaveFromItem(naming);
              setNaming(null);
              setNotice({ kind: "ok", text: "Theme saved." });
            }}
          >
            <input autoFocus value={naming} maxLength={40} onChange={(e) => setNaming(e.target.value)} className="input h-9" aria-label="New theme name" placeholder="Theme name" />
            <button type="submit" className="btn btn-primary h-9" disabled={!naming.trim()}>
              Save
            </button>
            <button type="button" onClick={() => setNaming(null)} className="btn btn-ghost h-9">
              Cancel
            </button>
          </form>
        )}
        {store.custom.length === 0 ? (
          <p className="rounded-lg border border-dashed border-line-strong p-3 text-xs text-fg-subtle">
            None yet. Set the Text style and background of an item, then press <strong>Save this item's look</strong>.
          </p>
        ) : (
          <div className="grid grid-cols-2 gap-2 @[30rem]/out:grid-cols-3">{store.custom.map(card)}</div>
        )}
      </div>
    </div>
  );
};
