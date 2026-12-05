// 2026-12-02 (Jarvis): moved verbatim from RemoteControl.tsx (review #10: split the big file). No behavior change.
// 2026-12-05 (Jarvis): + online mode (live site): the phone types the 8-character room code instead of the PIN.
import React, { useState } from "react";
import { MonitorPlay } from "lucide-react";
import { CODE_LENGTH, formatCode, normCode } from "../../lib/remoteCloudCore";

// ---------------------------------------------------------------- PIN screen
export const PinScreen: React.FC<{
  onToken: (t: string) => void;
  message?: string;
  /** 2026-12-05: online remote — tries the code; returns null when joined, otherwise the message to show. */
  onCode?: (code: string) => Promise<string | null>;
}> = ({ onToken, message, onCode }) => {
  const [pin, setPin] = useState("");
  const [error, setError] = useState(message || "");
  const [busy, setBusy] = useState(false);
  const cloud = !!onCode;
  const need = cloud ? CODE_LENGTH : 6;

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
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
      setError(j.error || (r.status === 404 ? "Walang phone remote sa server na ito." : "Hindi makakonekta."));
      setPin("");
    } catch {
      setError("Hindi maabot ang laptop. Parehong WiFi ba kayo?");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="flex min-h-dvh flex-col items-center justify-center bg-canvas px-6 text-fg">
      <form onSubmit={submit} className="w-full max-w-xs space-y-5 text-center">
        <div>
          <MonitorPlay className="mx-auto mb-3 h-10 w-10 text-accent" />
          <h1 className="text-xl font-semibold">WorshipTech-Pro Remote</h1>
          <p className="mt-1 text-sm text-fg-muted">
            {cloud
              ? "Ilagay ang code na nasa laptop (Simulator → Output → Phone remote)."
              : "Ilagay ang PIN na nasa laptop (Simulator → Output → Phone remote)."}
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
      </form>
    </div>
  );
};
