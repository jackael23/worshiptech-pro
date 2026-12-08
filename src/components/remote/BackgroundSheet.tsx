// 2026-12-02 (Jarvis): moved verbatim from RemoteControl.tsx (review #10: split the big file). No behavior change.
// 2026-12-08 (Mira): + upload a background picture / video from the phone.
import React, { useEffect, useRef, useState } from "react";
import { X, Check, Upload } from "lucide-react";
import type { RemoteCmd, RemoteSnapshot, RemoteLibrary, RemoteBackground } from "../../lib/remoteLink";
import { shrinkImage } from "../../lib/imageShrink";

/** 2026-12-08 (Mira): how an upload from this phone ended (server message "upload-done"). */
export interface UploadDone {
  id: string;
  mediaId?: string;
  error?: string;
}

const IMAGE_MAX = 25 * 1024 * 1024; // same as the server (remoteServer.ts RL.IMAGE_MAX) and the Media tab
const VIDEO_MAX = 200 * 1024 * 1024;
const IMAGE_TYPES = ["image/jpeg", "image/png", "image/webp"];
const VIDEO_TYPES = ["video/mp4", "video/webm"];

type UpState =
  | { step: "idle" }
  | { step: "prep" }
  | { step: "sending"; pct: number }
  | { step: "saving"; id: string }
  | { step: "done"; text: string }
  | { step: "error"; text: string };

/** Sends the file to the laptop with progress; resolves the upload id (the laptop then saves it in Media). */
function sendFile(token: string, blob: Blob, type: string, name: string, onPct: (pct: number) => void): Promise<string> {
  return new Promise((resolve, reject) => {
    const x = new XMLHttpRequest();
    x.open("POST", "/api/remote/upload");
    x.setRequestHeader("Content-Type", type);
    x.setRequestHeader("X-Remote-Token", token);
    x.setRequestHeader("X-File-Name", encodeURIComponent(name));
    x.upload.onprogress = (e) => e.lengthComputable && onPct(Math.round((e.loaded / e.total) * 100));
    x.onload = () => {
      let j: { id?: string; error?: string } = {};
      try {
        j = JSON.parse(x.responseText);
      } catch {
        /* not JSON */
      }
      if (x.status === 202 && j.id) resolve(j.id);
      else reject(new Error(j.error || (x.status === 401 ? "Mag-login ulit (PIN)." : "Hindi natuloy ang upload. Subukan ulit.")));
    };
    x.onerror = () => reject(new Error("Naputol ang koneksyon sa laptop. Subukan ulit."));
    x.send(blob);
  });
}

/** Lyrics background from the phone: one schedule item, or the whole schedule (every item now + the ones added later). */
export const BackgroundSheet: React.FC<{
  snap: RemoteSnapshot | null;
  library: RemoteLibrary | null;
  cmd: (c: RemoteCmd) => void;
  disabled: boolean;
  onClose: () => void;
  /** 2026-12-08 (Mira): for uploads from this phone */
  token: string;
  uploadDone: UploadDone | null;
}> = ({ snap, library, cmd, disabled, onClose, token, uploadDone }) => {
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
  // ---- 2026-12-08 (Mira): upload a picture / video from this phone to the laptop's Media ----
  const [up, setUp] = useState<UpState>({ step: "idle" });
  const [useNow, setUseNow] = useState(true);
  const fileRef = useRef<HTMLInputElement | null>(null);
  /** where the new background goes once the laptop saved it (chosen when the upload started) */
  const applyTo = useRef<{ all: boolean; itemId?: string } | null>(null);
  const busy = up.step === "prep" || up.step === "sending" || up.step === "saving";
  const startUpload = async (file: File) => {
    const video = file.type.startsWith("video/") || /\.(mp4|webm|mov)$/i.test(file.name);
    applyTo.current = useNow && canPick ? { all, itemId: target?.id } : null;
    try {
      let blob: Blob = file;
      let type = file.type.toLowerCase();
      if (video) {
        if (!type) type = /\.webm$/i.test(file.name) ? "video/webm" : /\.mp4$/i.test(file.name) ? "video/mp4" : "";
        if (!VIDEO_TYPES.includes(type)) throw new Error("MP4 o WebM lang ang puwedeng video (hindi puwede ang .MOV ng iPhone).");
        if (file.size > VIDEO_MAX) throw new Error("Sobrang laki ng video (max 200 MB).");
      } else {
        if (!IMAGE_TYPES.includes(type)) throw new Error("JPG, PNG o WebP lang ang puwedeng larawan.");
        setUp({ step: "prep" });
        // smaller before sending (projector size) — quicker on the church WiFi
        ({ blob, type } = await shrinkImage(file, type));
        if (blob.size > IMAGE_MAX) throw new Error("Sobrang laki ng larawan (max 25 MB).");
      }
      setUp({ step: "sending", pct: 0 });
      const id = await sendFile(token, blob, type, file.name.replace(/\.[^.]+$/, ""), (pct) => setUp({ step: "sending", pct }));
      setUp((s) => (s.step === "sending" ? { step: "saving", id } : s));
    } catch (e) {
      setUp({ step: "error", text: e instanceof Error ? e.message : "Hindi natuloy ang upload." });
    }
  };
  useEffect(() => {
    if (!uploadDone || up.step !== "saving" || uploadDone.id !== up.id) return;
    if (!uploadDone.mediaId) return setUp({ step: "error", text: uploadDone.error || "Hindi na-save sa laptop." });
    const to = applyTo.current;
    if (to?.all) cmd({ type: "set-bg", scope: "all", bgId: uploadDone.mediaId });
    else if (to?.itemId) cmd({ type: "set-bg", scope: "item", itemId: to.itemId, bgId: uploadDone.mediaId });
    setUp({ step: "done", text: to ? "Na-upload at ginamit na." : "Na-upload! Nasa Media na ng laptop." });
    // `up` too: a small picture can be saved before this phone hears the 202
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [uploadDone, up]);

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

        {/* 2026-12-08 (Mira): upload from this phone (goes to the laptop's Media, like the Media tab's upload) */}
        <div className="rounded-lg border border-line bg-surface-2 p-3" data-testid="remote-upload">
          <input
            ref={fileRef}
            type="file"
            accept="image/jpeg,image/png,image/webp,video/mp4,video/webm"
            className="hidden"
            data-testid="remote-upload-input"
            onChange={(e) => {
              const f = e.target.files?.[0];
              e.target.value = "";
              if (f) void startUpload(f);
            }}
          />
          <button onClick={() => fileRef.current?.click()} disabled={disabled || busy} className="btn btn-primary h-12 w-full rounded-xl text-sm" data-testid="remote-upload-pick">
            <Upload className="h-4 w-4" />
            Mag-upload mula sa phone
          </button>
          <label className="mt-2 flex items-center gap-2 text-xs text-fg-muted">
            <input type="checkbox" checked={useNow} onChange={(e) => setUseNow(e.target.checked)} disabled={busy} className="h-4 w-4" data-testid="remote-upload-use" />
            Gamitin agad sa {all ? "buong schedule" : target ? `"${target.title}"` : "napiling item"}
          </label>
          {up.step === "idle" && <p className="mt-1 text-[11px] text-fg-subtle">Larawan (JPG / PNG / WebP) o video (MP4 / WebM, max 200 MB). Mabagal ang malaking video sa mahinang WiFi.</p>}
          {up.step === "prep" && <p className="mt-2 text-xs text-fg-muted" role="status">Inihahanda ang larawan…</p>}
          {up.step === "sending" && (
            <div className="mt-2" role="status" aria-label={`Ina-upload ${up.pct}%`}>
              <div className="h-2 overflow-hidden rounded-full bg-surface-3">
                <div className="h-full bg-accent transition-[width]" style={{ width: `${up.pct}%` }} />
              </div>
              <p className="mt-1 text-xs text-fg-muted">Ina-upload… {up.pct}% · huwag munang isara ito</p>
            </div>
          )}
          {up.step === "saving" && <p className="mt-2 text-xs text-fg-muted" role="status">Sine-save sa laptop…</p>}
          {up.step === "done" && <p className="notice-info mt-2 text-sm" role="status" data-testid="remote-upload-ok">{up.text}</p>}
          {up.step === "error" && <p className="notice-warn mt-2 text-sm" role="alert" data-testid="remote-upload-error">{up.text}</p>}
        </div>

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
