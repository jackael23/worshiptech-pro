// 2026-12-09 (Mira): QR code for the phone remote's first login (Jack). Scanning it opens the remote on the phone
// AND logs in: the PIN rides in the link's #hash (`/?remote#pin=123456`). A #hash is never sent to the server, so
// the PIN does not land in server logs; the phone removes it from the address bar right away (RemoteControl.tsx).
// The QR shows only where the PIN already shows (the laptop at localhost), so it gives nothing new away.
// Drawn as plain SVG rects (no innerHTML). Black on a white box always, even in dark theme — phone cameras need it.
import React, { useMemo } from "react";
import qrcode from "qrcode-generator";

/** Link that a QR code carries: the LAN address of the remote + the PIN in the hash. */
export const remoteQrLink = (url: string, pin: string) => `${url}#pin=${encodeURIComponent(pin)}`;

export const RemoteQr: React.FC<{ text: string; size?: number }> = ({ text, size = 168 }) => {
  const qr = useMemo(() => {
    try {
      const q = qrcode(0, "M"); // 0 = smallest version that fits; M = survives a bit of glare on a projector-lit room
      q.addData(text);
      q.make();
      return q;
    } catch {
      return null; // text too long for a QR code — never for our short links
    }
  }, [text]);
  if (!qr) return null;

  const n = qr.getModuleCount();
  const quiet = 2; // white border (modules); the white box padding adds the rest
  const cells: React.ReactNode[] = [];
  for (let r = 0; r < n; r++)
    for (let c = 0; c < n; c++) if (qr.isDark(r, c)) cells.push(<rect key={r * n + c} x={c + quiet} y={r + quiet} width={1.02} height={1.02} />);

  return (
    <svg
      viewBox={`0 0 ${n + quiet * 2} ${n + quiet * 2}`}
      width={size}
      height={size}
      role="img"
      aria-label="Phone remote QR code"
      data-testid="remote-qr"
      shapeRendering="crispEdges"
      className="block rounded bg-white"
    >
      <rect width="100%" height="100%" fill="#fff" />
      <g fill="#000">{cells}</g>
    </svg>
  );
};

/** The likely WiFi address first: 192.168.x.x is what most church routers give. */
const pickDefault = (urls: string[]) => Math.max(0, urls.findIndex((u) => /^http:\/\/192\.168\./.test(u)));

/**
 * "Buksan sa phone" block of the Phone remote panel: QR code of one address + the list of addresses.
 * Tapping an address switches the QR to it (a laptop with LAN + WiFi, or a VPN, has more than one).
 */
export const RemoteLinks: React.FC<{ urls: string[]; pin: string }> = ({ urls, pin }) => {
  const [chosen, setChosen] = React.useState<string>("");
  const url = urls.includes(chosen) ? chosen : urls[pickDefault(urls)];
  if (!url) return <p className="notice-warn">No network found. Connect the laptop to WiFi.</p>;

  return (
    <div className="space-y-2">
      <div className="flex items-start gap-3">
        <div className="shrink-0 rounded-md bg-white p-1.5">
          <RemoteQr text={remoteQrLink(url, pin)} size={136} />
        </div>
        <div className="min-w-0 space-y-1">
          <p className="text-fg">Scan with the phone's camera</p>
          <p>The remote opens and logs in by itself (the PIN is included). The phone must be on the laptop's WiFi.</p>
        </div>
      </div>
      <div>
        <div className="mb-1">Or type this in the phone's browser:</div>
        <ul className="space-y-1">
          {urls.map((u) => (
            <li key={u}>
              <button
                type="button"
                onClick={() => setChosen(u)}
                aria-pressed={u === url}
                title={urls.length > 1 ? "Use this for the QR code" : undefined}
                className={`w-full select-all break-all rounded px-2 py-1 text-left font-mono text-sm text-fg ${
                  u === url && urls.length > 1 ? "bg-surface ring-1 ring-accent" : "bg-surface"
                }`}
              >
                {u}
              </button>
            </li>
          ))}
        </ul>
        {urls.length > 1 && <p className="mt-1">If there are several, choose the WiFi address (often 192.168.x.x). Click one to put it in the QR code.</p>}
      </div>
    </div>
  );
};
