"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";

/**
 * While a payment is being confirmed (webhook not in yet), re-check the
 * order every few seconds for up to a minute.
 */
export function PaymentStatusRefresher({ intervalMs = 3000, maxChecks = 20 }: { intervalMs?: number; maxChecks?: number }) {
  const router = useRouter();
  const [checks, setChecks] = useState(0);
  useEffect(() => {
    if (checks >= maxChecks) return;
    const timer = globalThis.setTimeout(() => {
      router.refresh();
      setChecks((value) => value + 1);
    }, intervalMs);
    return () => globalThis.clearTimeout(timer);
  }, [checks, intervalMs, maxChecks, router]);
  return checks >= maxChecks ? (
    <p className="mt-2 text-sm text-muted">Still waiting for Paystack. If you paid, we&apos;ll confirm it shortly; you can also refresh this page.</p>
  ) : null;
}
