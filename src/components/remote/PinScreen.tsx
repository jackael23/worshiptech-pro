// 2026-12-09 (Mira): + autoPin — the PIN from the laptop's QR code; logs in by itself once (no typing).
// 2026-12-08 (Mira): + note that this phone remembers the login.
// 2026-12-02 (Jarvis): moved verbatim from RemoteControl.tsx (review #10: split the big file). No behavior change.
import React, { useEffect, useRef, useState } from "react";
import { MonitorPlay } from "lucide-react";

// ---------------------------------------------------------------- PIN screen
export const PinScreen: React.FC<{
  onToken: (t: string) => void;
  message?: string;
  autoPin?: string;
  onAutoPinUsed?: () => void;
}> = ({ onToken, message, autoPin = "", onAutoPinUsed }) => {
  const [pin, setPin] = useState(autoPin);
  const [error, setError] = useState(message || "");
  const [busy, setBusy] = useState(false);

  const login = async (pin: string) => {
    if (pin.length !== 6 || busy) return;
    setBusy(true);
    setError("");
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
    if (!autoPin || autoDone.current) return;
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
          <p className="mt-1 text-sm text-fg-muted">Ilagay ang PIN na nasa laptop (Simulator → Output → Phone remote), o i-scan ang QR code doon.</p>
        </div>
        <input
          value={pin}
          onChange={(e) => setPin(e.target.value.replace(/\D/g, "").slice(0, 6))}
          inputMode="numeric"
          autoComplete="one-time-code"
          autoFocus
          aria-label="PIN"
          placeholder="••••••"
          className="input h-16 w-full text-center font-mono text-3xl tracking-[0.4em]"
        />
        {error && (
          <p role="alert" className="notice-warn text-left text-sm">
            {error}
          </p>
        )}
        <button type="submit" disabled={pin.length !== 6 || busy} className="btn btn-primary btn-lg h-14 w-full text-base">
          {busy ? "Kumokonekta…" : "Connect"}
        </button>
        <p className="text-xs text-fg-subtle">Tatandaan ng phone na ito ang login hanggang 24 oras, o hanggang palitan ang PIN sa laptop.</p>
      </form>
    </div>
  );
};
