"use client";

import { createContext, useCallback, useContext, useMemo, useState, useSyncExternalStore, type ReactNode } from "react";
import { MAX_QUANTITY, type CartLine } from "@/lib/cart/pricing";
import { cartStore } from "@/lib/cart/storage";
import { trackPixel } from "@/lib/pixels/client";
import { recordStep } from "@/lib/pixels/funnel";

type CartContextValue = {
  lines: CartLine[];
  count: number;
  add: (productId: string, quantity?: number, options?: { open?: boolean }) => void;
  setQuantity: (productId: string, quantity: number) => void;
  remove: (productId: string) => void;
  clear: () => void;
  isOpen: boolean;
  open: () => void;
  close: () => void;
};

const CartContext = createContext<CartContextValue | null>(null);

export function CartProvider({ children }: { children: ReactNode }) {
  const lines = useSyncExternalStore(cartStore.subscribe, cartStore.getSnapshot, cartStore.getServerSnapshot);
  const [isOpen, setOpen] = useState(false);

  const add = useCallback((productId: string, quantity = 1, options: { open?: boolean } = {}) => {
    const current = cartStore.getSnapshot();
    const existing = current.find((line) => line.productId === productId);
    cartStore.set(
      existing
        ? current.map((line) =>
            line.productId === productId ? { ...line, quantity: Math.min(MAX_QUANTITY, line.quantity + quantity) } : line,
          )
        : [...current, { productId, quantity }],
    );
    trackPixel("AddToCart", [{ id: productId, quantity }]);
    if (options.open !== false) {
      setOpen(true);
      recordStep("cart");
    }
  }, []);

  const setQuantity = useCallback((productId: string, quantity: number) => {
    const current = cartStore.getSnapshot();
    cartStore.set(
      quantity <= 0
        ? current.filter((line) => line.productId !== productId)
        : current.map((line) => (line.productId === productId ? { ...line, quantity: Math.min(MAX_QUANTITY, quantity) } : line)),
    );
  }, []);

  const remove = useCallback((productId: string) => {
    cartStore.set(cartStore.getSnapshot().filter((line) => line.productId !== productId));
  }, []);

  const value = useMemo<CartContextValue>(
    () => ({
      lines,
      count: lines.reduce((sum, line) => sum + line.quantity, 0),
      add,
      setQuantity,
      remove,
      clear: () => cartStore.set([]),
      isOpen,
      open: () => {
        setOpen(true);
        recordStep("cart");
      },
      close: () => setOpen(false),
    }),
    [lines, add, setQuantity, remove, isOpen],
  );

  return <CartContext.Provider value={value}>{children}</CartContext.Provider>;
}

export function useCart(): CartContextValue {
  const context = useContext(CartContext);
  if (!context) throw new Error("useCart must be used inside <CartProvider>");
  return context;
}
