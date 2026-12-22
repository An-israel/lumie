"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { supabaseBrowser } from "@/lib/supabase/browser";

type Setup = { factorId: string; qr: string; secret: string } | null;

/** Set up or enter the authenticator-app code (TOTP). */
export function MfaClient({ enrolled }: { enrolled: boolean }) {
  const router = useRouter();
  const [setup, setSetup] = useState<Setup>(null);
  const [factorId, setFactorId] = useState<string | null>(null);
  const [code, setCode] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    const supabase = supabaseBrowser();
    (async () => {
      const { data: factors } = await supabase.auth.mfa.listFactors();
      const verified = factors?.totp.find((f) => f.status === "verified");
      if (verified) return setFactorId(verified.id);
      // Remove half-finished set-ups, then start a fresh one.
      for (const factor of factors?.all ?? []) {
        if (factor.status !== "verified") await supabase.auth.mfa.unenroll({ factorId: factor.id });
      }
      const { data, error: enrollError } = await supabase.auth.mfa.enroll({ factorType: "totp", friendlyName: `Lumie ${Date.now()}` });
      if (enrollError || !data) return setError("Couldn't start two-factor set-up. Reload the page.");
      setSetup({ factorId: data.id, qr: data.totp.qr_code, secret: data.totp.secret });
      setFactorId(data.id);
    })();
  }, [enrolled]);

  async function verify(event: React.FormEvent) {
    event.preventDefault();
    if (!factorId || busy) return;
    setBusy(true);
    setError(null);
    const { error: verifyError } = await supabaseBrowser().auth.mfa.challengeAndVerify({ factorId, code: code.replace(/\s/g, "") });
    if (verifyError) {
      setError("That code didn't work. Check the time on your phone and try the newest code.");
      setBusy(false);
      return;
    }
    router.replace("/admin");
    router.refresh();
  }

  return (
    <div className="space-y-5">
      {setup && (
        <div className="space-y-3 rounded-xl bg-white p-4">
          <p>1. Open an authenticator app (Google Authenticator, Microsoft Authenticator, 1Password…) and scan this code:</p>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={setup.qr} alt="QR code for your authenticator app" width={200} height={200} className="mx-auto" />
          <p className="text-sm">
            Can&apos;t scan? Enter this key: <code data-testid="totp-secret" className="break-all font-mono font-semibold">{setup.secret}</code>
          </p>
          <p>2. Enter the 6-digit code it shows.</p>
        </div>
      )}
      <form onSubmit={verify} className="space-y-3">
        <label htmlFor="code" className="font-semibold">Authenticator code</label>
        <input
          id="code"
          inputMode="numeric"
          autoComplete="one-time-code"
          pattern="[0-9 ]{6,7}"
          value={code}
          onChange={(e) => setCode(e.target.value)}
          className="min-h-tap w-full rounded-lg border border-muted/40 bg-white px-3 text-center font-mono text-xl tracking-widest"
          required
        />
        {error && <p role="alert" className="font-semibold text-[#B42318]">{error}</p>}
        <button type="submit" disabled={busy || !factorId} className="min-h-tap w-full rounded-full bg-night font-bold text-white disabled:opacity-60">
          {busy ? "Checking…" : "Verify"}
        </button>
      </form>
    </div>
  );
}
