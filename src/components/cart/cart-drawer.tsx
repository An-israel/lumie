"use client";

import { useEffect, useRef } from "react";
import { useCart } from "./cart-provider";
import { CartContents } from "./cart-contents";

/**
 * Cart drawer on the native <dialog> element: the browser handles the focus
 * trap, Escape to close and the backdrop. It only opens when the customer
 * adds to cart or taps the cart button (no pop-ups).
 */
export function CartDrawer() {
  const { isOpen, close } = useCart();
  const dialog = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const element = dialog.current;
    if (!element) return;
    if (isOpen && !element.open) element.showModal();
    if (!isOpen && element.open) element.close();
  }, [isOpen]);

  return (
    <dialog
      ref={dialog}
      onClose={close}
      onClick={(event) => {
        if (event.target === dialog.current) close(); // tap on the backdrop
      }}
      aria-labelledby="cart-title"
      className="m-0 ml-auto mt-auto max-h-[90dvh] w-full max-w-md overflow-y-auto rounded-t-3xl bg-white p-0 backdrop:bg-night/60 sm:mt-0 sm:h-dvh sm:max-h-none sm:rounded-none"
    >
      <div className="sticky top-0 flex items-center justify-between border-b border-mist bg-white px-5 py-3">
        <h2 id="cart-title" className="text-xl font-bold">Your cart</h2>
        <button type="button" onClick={close} className="flex h-tap w-12 items-center justify-center text-2xl" aria-label="Close cart">
          ×
        </button>
      </div>
      <div className="px-5 pb-6">{isOpen && <CartContents onNavigate={close} />}</div>
    </dialog>
  );
}
