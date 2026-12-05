// 2026-12-03 (Mira): when this bundle was built. Vite replaces __BUILD_TIME__ (vite.config.ts `define`).
// Shown in the footer so a hard reload tells whether the live site has the newest deploy.
declare const __BUILD_TIME__: string;

const RAW: string = typeof __BUILD_TIME__ === "string" ? __BUILD_TIME__ : "";

/** e.g. "Dis 3, 2026 · 2:05 PM" in Manila time, or "" if unknown. */
export function buildLabel(): string {
  const d = new Date(RAW);
  if (!RAW || Number.isNaN(d.getTime())) return "";
  try {
    return d.toLocaleString("en-PH", {
      timeZone: "Asia/Manila",
      year: "numeric",
      month: "short",
      day: "numeric",
      hour: "numeric",
      minute: "2-digit",
    });
  } catch {
    return d.toISOString().slice(0, 16).replace("T", " ") + " UTC";
  }
}

export const BUILD_TIME_ISO = RAW;
