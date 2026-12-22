"use client";

import { useEffect, useState } from "react";
import type { CartLine, PricedCart } from "@/lib/cart/pricing";
import { validateCart } from "@/lib/cart/validate";

type State = { cart: PricedCart | null; loading: boolean; error: string | null };

/** Re-validates the cart with the server whenever it changes. */
export function usePricedCart(lines: CartLine[], enabled = true) {
  const [state, setState] = useState<State>({ cart: null, loading: false, error: null });
  const [attempt, setAttempt] = useState(0);
  const key = JSON.stringify(lines);

  useEffect(() => {
    if (!enabled) return;
    let cancelled = false;
    const timer = setTimeout(async () => {
      setState((previous) => ({ ...previous, loading: true, error: null }));
      try {
        const result = await validateCart(JSON.parse(key) as CartLine[]);
        if (cancelled) return;
        setState(result.ok ? { cart: result.cart, loading: false, error: null } : { cart: null, loading: false, error: result.error });
      } catch {
        if (!cancelled) setState((previous) => ({ ...previous, loading: false, error: "We couldn't check your cart. Check your connection and try again." }));
      }
    }, 150);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [key, enabled, attempt]);

  return { ...state, retry: () => setAttempt((n) => n + 1) };
}
