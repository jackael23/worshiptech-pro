// 2026-12-02 (Jarvis): moved verbatim from RemoteControl.tsx (review #10: split the big file). No behavior change.
import React from "react";
import type { RemoteSnapshot } from "../../lib/remoteLink";

export const NotesTab: React.FC<{ snap: RemoteSnapshot; clock: string }> = ({ snap, clock }) => {
  const { live, next } = snap;
  const main = live.isBlackout ? "(BLACK)" : live.currentSlideText || (live.currentSlideImage ? "(larawan sa screen)" : "—");
  return (
    <div className="mx-auto flex min-h-full max-w-2xl flex-col gap-4 bg-black p-4 text-white">
      <div className="flex items-center justify-between border-b border-zinc-800 pb-2 font-mono text-sm text-zinc-400">
        <span className="truncate">{live.currentSlideLabel || "—"}</span>
        <span className="rounded bg-zinc-900 px-2 text-lg text-white tabular-nums">{clock}</span>
      </div>
      {live.currentSlideNotes ? (
        <div>
          <div className="mb-1 text-xs font-semibold uppercase tracking-wider text-sky-400">Notes</div>
          <p className="whitespace-pre-line text-2xl font-semibold leading-snug text-emerald-300" data-testid="remote-notes">
            {live.currentSlideNotes}
          </p>
        </div>
      ) : null}
      <div>
        <div className="mb-1 text-xs font-semibold uppercase tracking-wider text-zinc-500">Ngayon</div>
        <p className={`whitespace-pre-line font-semibold leading-snug ${live.currentSlideNotes ? "text-lg text-zinc-300" : "text-3xl"}`}>{main}</p>
      </div>
      <div className="mt-auto border-t border-zinc-800 pt-3">
        <div className="mb-1 text-xs font-semibold uppercase tracking-wider text-sky-400">Next</div>
        <p className="whitespace-pre-line text-xl text-yellow-300">{next ? next.text || next.label : "(dulo ng item)"}</p>
      </div>
    </div>
  );
};
