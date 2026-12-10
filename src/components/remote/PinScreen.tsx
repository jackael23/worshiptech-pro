// 2026-12-10 (Jarvis): merged — online mode (12-05, Jarvis) + QR autoPin and "remembers the login" note (12-08/09, Mira).
// 2026-12-09 (Mira): + autoPin — the PIN from the laptop's QR code; logs in by itself once (no typing).
// 2026-12-08 (Mira): + note that this phone remembers the login.
// 2026-12-05 (Jarvis): + online mode (live site): the phone types the 8-character room code instead of the PIN.
// 2026-12-02 (Jarvis): moved verbatim from RemoteControl.tsx (review #10: split the big file). No behavior change.
import React, { useEffect, useRef, useState } from "react";
import { MonitorPlay } from "lucide-react";
import { CODE_LENGTH, formatCode, normCode } from "../../lib/remoteCloudCore";

// ---------------------------------------------------------------- PIN screen
export const PinScreen: React.FC<{
  onToken: (t: string) => void;
  message?: string;
  /** 2026-12-05: online remote — tries the code; returns null when joined, otherwise the message to show. */
  onCode?: (code: string) => Promise<string | null>;
  /** 2026-12-09: PIN from the laptop's QR code (local server only). */
  autoPin?: string;
  onAutoPinUsed?: () => void;
}> = ({ onToken, message, onCode, autoPin = "", onAutoPinUsed }) => {
  const cloud = !!onCode;
  const [pin, setPin] = useState(cloud ? "" : autoPin);
  const [error, setError] = useState(message || "");
  const [busy, setBusy] = useState(false);
  const need = cloud ? CODE_LENGTH : 6;

  const login = async (pin: string) => {
    if (pin.length !== need || busy) return;
    setBusy(true);
    setError("");
    if (onCode) {
      const err = await onCode(pin).catch(() => "Hindi makakonekta. May internet ba ang phone?");
      setBusy(false);
      if (err) {
        setError(err);
        setPin("");
      }
      return;
    }
    try {
      const r = await fetch("/api/remote/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ pin }),
      });
      const j = await r.json().catch(() => ({}));
      if (r.ok && j.token) return onToken(j.token);
      // 2026-12-09: a wrong PIN from a QR code = an old QR (the laptop made a New PIN since)
      const fromQr = pin === autoPin && r.status === 401;
      setError(fromQr ? "Luma na ang QR code (napalitan ang PIN). I-scan ulit ang QR sa laptop, o i-type ang PIN." : j.error || (r.status === 404 ? "Walang phone remote sa server na ito." : "Hindi makakonekta."));
      setPin("");
    } catch {
      setError("Hindi maabot ang laptop. Parehong WiFi ba kayo?");
    } finally {
      setBusy(false);
    }
  };

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    login(pin);
  };

  // 2026-12-09: QR code → log in right away, once (a ref, so React's double effect in dev does not send it twice)
  const autoDone = useRef(false);
  useEffect(() => {
    if (cloud || !autoPin || autoDone.current) return;
    autoDone.current = true;
    onAutoPinUsed?.();
    login(autoPin);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <div className="flex min-h-dvh flex-col items-center justify-center bg-canvas px-6 text-fg">
      <form onSubmit={submit} className="w-full max-w-xs space-y-5 text-center">
        <div>
          <MonitorPlay className="mx-auto mb-3 h-10 w-10 text-accent" />
          <h1 className="text-xl font-semibold">WorshipTech-Pro Remote</h1>
          <p className="mt-1 text-sm text-fg-muted">
            {cloud
              ? "Ilagay ang code na nasa laptop (Simulator → Output → Phone remote)."
              : "Ilagay ang PIN na nasa laptop (Simulator → Output → Phone remote), o i-scan ang QR code doon."}
          </p>
        </div>
        <input
          value={cloud ? formatCode(pin) : pin}
          onChange={(e) => setPin(cloud ? normCode(e.target.value) : e.target.value.replace(/\D/g, "").slice(0, 6))}
          inputMode={cloud ? "text" : "numeric"}
          autoComplete={cloud ? "off" : "one-time-code"}
          autoCapitalize={cloud ? "characters" : undefined}
          spellCheck={false}
          autoFocus
          aria-label={cloud ? "Code" : "PIN"}
          placeholder={cloud ? "XXXX-XXXX" : "••••••"}
          className={`input h-16 w-full text-center font-mono ${cloud ? "text-2xl tracking-[0.2em]" : "text-3xl tracking-[0.4em]"}`}
        />
        {error && (
          <p role="alert" className="notice-warn text-left text-sm">
            {error}
          </p>
        )}
        <button type="submit" disabled={pin.length !== need || busy} className="btn btn-primary btn-lg h-14 w-full text-base">
          {busy ? "Kumokonekta…" : "Connect"}
        </button>
        {!cloud && <p className="text-xs text-fg-subtle">Tatandaan ng phone na ito ang login hanggang 24 oras, o hanggang palitan ang PIN sa laptop.</p>}
      </form>
    </div>
  );
};
