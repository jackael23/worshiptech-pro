/**
 * 2026-12-11 (Jarvis): drag-to-reorder for schedule lists (hiling ni Jack: "draggable ang mga kanta,
 * bukod sa arrow up/down"). Used by the laptop Simulator (sim/SchedulePanel.tsx) and the phone remote
 * (remote/ScheduleTab.tsx). Pointer events, so mouse, touch and pen all work; no new package.
 * The drag starts only from a grip handle (touch-action: none there), so click / double-click = LIVE
 * and normal scrolling of the list are unchanged.
 */
import React, { useCallback, useEffect, useRef, useState } from "react";

/** Returns a copy of `arr` with the item at `from` moved to index `to` (indexes clamped). */
export function moveItem<T>(arr: readonly T[], from: number, to: number): T[] {
  const out = arr.slice();
  if (from < 0 || from >= out.length) return out;
  const dest = Math.max(0, Math.min(out.length - 1, to));
  const [it] = out.splice(from, 1);
  out.splice(dest, 0, it);
  return out;
}

/**
 * Where the dragged row lands: the number of OTHER rows whose middle is above the pointer.
 * `mids` = each row's vertical middle (same coordinates as `y`), in list order.
 */
export function dropIndex(mids: readonly number[], from: number, y: number): number {
  let to = 0;
  for (let i = 0; i < mids.length; i++) if (i !== from && mids[i] < y) to++;
  return to;
}

/** -1 = this row slides up one place, 1 = down one place, 0 = stays (while row `from` is dragged to `to`). */
export function shiftFor(idx: number, from: number, to: number): -1 | 0 | 1 {
  if (idx === from) return 0;
  if (from < to && idx > from && idx <= to) return -1;
  if (to < from && idx >= to && idx < from) return 1;
  return 0;
}

function scrollParent(el: HTMLElement | null): HTMLElement | null {
  for (let p = el?.parentElement; p; p = p.parentElement) {
    const oy = getComputedStyle(p).overflowY;
    if ((oy === "auto" || oy === "scroll") && p.scrollHeight > p.clientHeight) return p;
  }
  return (document.scrollingElement as HTMLElement | null) ?? null;
}

type Drag = { from: number; to: number; dy: number; step: number };

/**
 * `onReorder(from, to)` runs once, when the row is dropped somewhere new (or on ↑/↓ with the grip focused).
 * Spread `gripProps(idx)` on the grip button and `rowProps(idx)` on the row (it sets ref + transform).
 */
export function useDragReorder(count: number, onReorder: (from: number, to: number) => void, disabled = false) {
  const rows = useRef<(HTMLElement | null)[]>([]);
  const [drag, setDrag] = useState<Drag | null>(null);
  const st = useRef<{ from: number; to: number; startY: number; y: number; scroller: HTMLElement | null; startScroll: number; grabOffset: number; step: number; raf: number; pointerId: number } | null>(null);
  const cb = useRef(onReorder);
  cb.current = onReorder;

  const update = useCallback(() => {
    const s = st.current;
    if (!s) return;
    const mids = rows.current.slice(0, count).map((r) => {
      if (!r) return Number.NEGATIVE_INFINITY;
      // remove the shift we added ourselves, so the midpoints are the rows' real places
      const b = r.getBoundingClientRect();
      const t = getComputedStyle(r).transform;
      const shiftY = t && t !== "none" ? new DOMMatrixReadOnly(t).m42 : 0;
      return b.top - shiftY + b.height / 2;
    });
    // the dragged row's middle (not the pointer) decides where it lands
    s.to = dropIndex(mids, s.from, s.y + s.grabOffset);
    const scrolled = (s.scroller?.scrollTop ?? 0) - s.startScroll;
    setDrag({ from: s.from, to: s.to, dy: s.y - s.startY + scrolled, step: s.step });
  }, [count]);

  // auto-scroll while the pointer is near the top / bottom edge of the list
  const tick = useCallback(() => {
    const s = st.current;
    if (!s) return;
    const sc = s.scroller;
    if (sc) {
      const isDoc = sc === document.scrollingElement;
      const top = isDoc ? 0 : sc.getBoundingClientRect().top;
      const bottom = isDoc ? window.innerHeight : sc.getBoundingClientRect().bottom;
      const edge = 48;
      const v = s.y < top + edge ? -Math.ceil((top + edge - s.y) / 4) : s.y > bottom - edge ? Math.ceil((s.y - (bottom - edge)) / 4) : 0;
      if (v) {
        sc.scrollTop += v;
        update();
      }
    }
    s.raf = requestAnimationFrame(tick);
  }, [update]);

  const finish = useCallback((commit: boolean) => {
    const s = st.current;
    if (!s) return;
    cancelAnimationFrame(s.raf);
    st.current = null;
    setDrag(null);
    if (commit && s.to !== s.from) cb.current(s.from, s.to);
  }, []);

  useEffect(() => {
    if (!drag) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        finish(false);
      }
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [drag !== null, finish]);

  useEffect(() => () => finish(false), [finish]);

  const gripProps = (idx: number) => ({
    onPointerDown: (e: React.PointerEvent<HTMLElement>) => {
      if (disabled || count < 2 || (e.pointerType === "mouse" && e.button !== 0)) return;
      e.preventDefault();
      e.stopPropagation();
      const row = rows.current[idx];
      if (!row) return;
      try {
        e.currentTarget.setPointerCapture(e.pointerId);
      } catch {
        /* ignore */
      }
      const next = rows.current[idx + 1] ?? rows.current[idx - 1];
      const rb = row.getBoundingClientRect();
      const step = next ? Math.abs(next.getBoundingClientRect().top - rb.top) : rb.height;
      const scroller = scrollParent(row);
      st.current = { from: idx, to: idx, startY: e.clientY, y: e.clientY, scroller, startScroll: scroller?.scrollTop ?? 0, grabOffset: rb.top + rb.height / 2 - e.clientY, step, raf: 0, pointerId: e.pointerId };
      setDrag({ from: idx, to: idx, dy: 0, step });
      st.current.raf = requestAnimationFrame(tick);
    },
    onPointerMove: (e: React.PointerEvent<HTMLElement>) => {
      const s = st.current;
      if (!s || e.pointerId !== s.pointerId) return;
      e.preventDefault();
      s.y = e.clientY;
      update();
    },
    onPointerUp: (e: React.PointerEvent<HTMLElement>) => {
      if (st.current && e.pointerId === st.current.pointerId) finish(true);
    },
    onPointerCancel: () => finish(false),
    onLostPointerCapture: () => finish(true),
    // the row's own click / double-click (select / LIVE) must not fire from the grip
    onClick: (e: React.MouseEvent) => e.stopPropagation(),
    onDoubleClick: (e: React.MouseEvent) => e.stopPropagation(),
    onKeyDown: (e: React.KeyboardEvent) => {
      if (disabled || (e.key !== "ArrowUp" && e.key !== "ArrowDown")) return;
      // preventDefault: the Simulator's global ↑/↓ (slides / LIVE) skips handled keys
      e.preventDefault();
      e.stopPropagation();
      const to = idx + (e.key === "ArrowUp" ? -1 : 1);
      if (to >= 0 && to < count) cb.current(idx, to);
    },
    onContextMenu: (e: React.MouseEvent) => e.preventDefault(),
    style: { touchAction: "none" } as React.CSSProperties,
    "aria-roledescription": "drag handle",
  });

  const rowProps = (idx: number) => {
    let style: React.CSSProperties | undefined;
    if (drag) {
      if (idx === drag.from) style = { transform: `translateY(${drag.dy}px)`, position: "relative", zIndex: 20, boxShadow: "0 8px 24px rgb(0 0 0 / 0.35)", transition: "none" };
      else {
        const sh = shiftFor(idx, drag.from, drag.to);
        style = { transform: sh ? `translateY(${sh * drag.step}px)` : undefined, transition: "transform 150ms ease" };
      }
    }
    return {
      ref: (el: HTMLElement | null) => {
        rows.current[idx] = el;
      },
      style,
      "data-dragging": drag?.from === idx ? "true" : undefined,
    };
  };

  return { gripProps, rowProps, dragging: drag !== null, dragFrom: drag?.from ?? null };
}
