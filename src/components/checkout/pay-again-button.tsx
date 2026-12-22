"use client";

import { useState } from "react";
import { retryPaymentWithKey, retryPaymentWithPhone } from "@/lib/payments/actions";

type Props =
  | { number: string; orderKey: string; phone?: never; label?: string }
  | { number: string; phone: string; orderKey?: never; label?: string };

/** Starts (or resumes) a Paystack payment and goes to Paystack's page. */
export function PayAgainButton({ number, orderKey, phone, label = "Pay now" }: Props) {
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function pay() {
    if (pending) return;
    setPending(true);
    setError(null);
    try {
      const result = orderKey ? await retryPaymentWithKey(number, orderKey) : await retryPaymentWithPhone(number, phone!);
      if (result.ok) {
        window.location.assign(result.url);
        return;
      }
      setError(result.message);
    } catch {
      setError("Your connection dropped. Please try again.");
    }
    setPending(false);
  }

  return (
    <div>
      <button
        type="button"
        onClick={pay}
        disabled={pending}
        className="min-h-tap w-full rounded-full bg-action px-6 text-lg font-bold text-action-ink disabled:opacity-60"
      >
        {pending ? "Opening Paystack…" : label}
      </button>
      {error && <p role="alert" className="mt-2 font-semibold text-[#B42318]">{error}</p>}
    </div>
  );
}
