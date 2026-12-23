"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { useCart } from "@/components/cart/cart-provider";
import { getCheckoutQuote, placeOrder, type QuoteResult } from "@/lib/checkout/actions";
import type { CheckoutField } from "@/lib/checkout/schema";
import type { DeliveryOption } from "@/lib/data/types";
import { formatNaira } from "@/lib/money";
import { trackPixel } from "@/lib/pixels/client";
import type { PixelItem } from "@/lib/pixels/shared";
import { AreaPicker } from "./area-picker";

const DRAFT_KEY = "lumie.checkout.draft.v1";
const IDEMPOTENCY_KEY = "lumie.checkout.key";

type Form = {
  customerName: string;
  phone: string;
  whatsapp: string;
  whatsappEdited: boolean;
  email: string;
  areaId: string;
  areaUnlisted: string;
  address: string;
  landmark: string;
  note: string;
  paymentMethod: "cod" | "paystack" | "";
};

const EMPTY: Form = {
  customerName: "", phone: "", whatsapp: "", whatsappEdited: false, email: "", areaId: "", areaUnlisted: "",
  address: "", landmark: "", note: "", paymentMethod: "",
};

// sessionStorage helpers: a dropped connection or an accidental refresh must
// not lose what the customer typed. Every access is wrapped in try/catch.
function readDraft(): Form {
  try {
    const raw = window.sessionStorage.getItem(DRAFT_KEY);
    return raw ? { ...EMPTY, ...(JSON.parse(raw) as Partial<Form>) } : EMPTY;
  } catch {
    return EMPTY;
  }
}
function writeDraft(form: Form) {
  try {
    window.sessionStorage.setItem(DRAFT_KEY, JSON.stringify(form));
  } catch {
    /* storage unavailable */
  }
}
function idempotencyKey(): string {
  try {
    const existing = window.sessionStorage.getItem(IDEMPOTENCY_KEY);
    if (existing) return existing;
    const key = crypto.randomUUID();
    window.sessionStorage.setItem(IDEMPOTENCY_KEY, key);
    return key;
  } catch {
    return crypto.randomUUID();
  }
}
function clearCheckoutSession() {
  try {
    window.sessionStorage.removeItem(DRAFT_KEY);
    window.sessionStorage.removeItem(IDEMPOTENCY_KEY);
  } catch {
    /* storage unavailable */
  }
}

const inputClass = "mt-1 min-h-tap w-full rounded-lg border border-muted/40 bg-white px-3 text-base aria-[invalid=true]:border-[#B42318]";

function Field({
  id, label, error, hint, children,
}: { id: string; label: React.ReactNode; error?: string; hint?: string; children: React.ReactNode }) {
  return (
    <div>
      <label htmlFor={id} className="font-semibold">{label}</label>
      {children}
      {error ? (
        <p id={`${id}-error`} className="mt-1 text-sm font-semibold text-[#B42318]">{error}</p>
      ) : hint ? (
        <p id={`${id}-hint`} className="mt-1 text-sm text-muted">{hint}</p>
      ) : null}
    </div>
  );
}

export function CheckoutForm({ options }: { options: DeliveryOption[] }) {
  const router = useRouter();
  const { lines, clear } = useCart();
  // Rendered in the browser only (see checkout-client.tsx), so the saved
  // draft can be the initial state.
  const [form, setForm] = useState<Form>(readDraft);
  const [errors, setErrors] = useState<Partial<Record<CheckoutField, string>>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [quote, setQuote] = useState<QuoteResult | null>(null);
  const [quoteLoading, setQuoteLoading] = useState(false);
  const errorSummary = useRef<HTMLDivElement>(null);

  useEffect(() => {
    writeDraft(form);
  }, [form]);

  // Set once the form is interactive: typing before then could be lost.
  // Browser tests wait for it before filling the form.
  const formRef = useRef<HTMLFormElement>(null);
  useEffect(() => {
    formRef.current?.setAttribute("data-ready", "");
  }, []);

  // Pixels: InitiateCheckout once the server has priced the cart; AddPaymentInfo
  // the first time a payment method is picked.
  const pixelSent = useRef({ initiate: false, payment: false });
  const pixelItems = (): PixelItem[] =>
    quote?.ok ? quote.cart.lines.map((line) => ({ id: line.productId, name: line.name, quantity: line.quantity, priceKobo: line.unitPriceKobo })) : [];
  useEffect(() => {
    if (!quote?.ok || pixelSent.current.initiate) return;
    pixelSent.current.initiate = true;
    trackPixel("InitiateCheckout", quote.cart.lines.map((line) => ({ id: line.productId, name: line.name, quantity: line.quantity, priceKobo: line.unitPriceKobo })), quote.cart.subtotalKobo);
  }, [quote]);
  const sendPaymentInfo = () => {
    if (pixelSent.current.payment || !quote?.ok) return;
    pixelSent.current.payment = true;
    trackPixel("AddPaymentInfo", pixelItems(), quote.quote.totalKobo);
  };
  const choosePayment = (method: "cod" | "paystack") => {
    update("paymentMethod", method);
    sendPaymentInfo();
  };

  const update = useCallback(<K extends keyof Form>(key: K, value: Form[K]) => {
    setForm((previous) => {
      const next = { ...previous, [key]: value };
      // WhatsApp follows the phone number until the customer edits it.
      if (key === "phone" && !previous.whatsappEdited) next.whatsapp = value as string;
      if (key === "whatsapp") next.whatsappEdited = true;
      return next;
    });
    setErrors((previous) => ({ ...previous, [key]: undefined }));
  }, []);

  // Server-calculated summary whenever the cart or area changes. Safe to
  // retry, so one automatic retry covers a dropped request on slow data.
  const linesKey = JSON.stringify(lines);
  useEffect(() => {
    if (lines.length === 0) return;
    let cancelled = false;
    const run = async (attempt: number) => {
      setQuoteLoading(true);
      try {
        const result = await getCheckoutQuote({ lines: JSON.parse(linesKey), areaId: form.areaId });
        if (!cancelled) setQuote(result);
      } catch {
        if (!cancelled && attempt === 0) setTimeout(() => !cancelled && run(1), 2000);
        else if (!cancelled) setQuote({ ok: false, error: "We couldn't load your order summary. Check your connection." });
      } finally {
        if (!cancelled) setQuoteLoading(false);
      }
    };
    run(0);
    return () => {
      cancelled = true;
    };
  }, [linesKey, form.areaId, lines.length]);

  const q = quote?.ok ? quote.quote : null;
  const codAllowed = Boolean(q?.codAllowed);
  const paystackAllowed = Boolean(q?.paystackAllowed && quote?.ok && quote.paystackEnabled);

  // The payment method actually used: the customer's choice if the chosen
  // area allows it, otherwise the one that is allowed (no pay on delivery
  // outside Lagos). The server enforces this as well.
  const paymentMethod: Form["paymentMethod"] =
    form.paymentMethod === "cod" && codAllowed
      ? "cod"
      : form.paymentMethod === "paystack" && paystackAllowed
        ? "paystack"
        : codAllowed
          ? "cod"
          : paystackAllowed
            ? "paystack"
            : "";

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (submitting) return; // one submission at a time
    setSubmitting(true);
    setFormError(null);
    // A pre-selected payment method still counts as payment info added.
    if (paymentMethod) sendPaymentInfo();
    try {
      const result = await placeOrder({
        idempotencyKey: idempotencyKey(),
        customerName: form.customerName,
        phone: form.phone,
        whatsapp: form.whatsapp,
        email: form.email,
        areaId: form.areaId,
        areaUnlisted: form.areaUnlisted,
        address: form.address,
        landmark: form.landmark,
        note: form.note,
        paymentMethod: paymentMethod || undefined,
        lines,
      });
      if (result.ok) {
        clear();
        clearCheckoutSession();
        if (result.paymentUrl) {
          // Paystack's secure checkout page; it sends the customer back to us.
          window.location.assign(result.paymentUrl);
          return;
        }
        router.push(`/order/${result.number}/thanks?key=${result.key}`);
        return;
      }
      setErrors(result.fieldErrors ?? {});
      setFormError(result.error);
      setSubmitting(false);
      requestAnimationFrame(() => errorSummary.current?.focus());
    } catch {
      // Network dropped: details are saved and the same idempotency key is
      // reused, so trying again can never create a second order.
      setFormError("Your connection dropped. Your details are saved. Tap “Place order” again.");
      setSubmitting(false);
      requestAnimationFrame(() => errorSummary.current?.focus());
    }
  }

  if (lines.length === 0) {
    return (
      <div className="py-10 text-center">
        <p className="text-lg font-semibold">Your cart is empty.</p>
        <Link href="/shop" className="mt-4 inline-block font-semibold">Go to the shop</Link>
      </div>
    );
  }

  const described = (field: CheckoutField, hint = false) =>
    errors[field] ? `${field}-error` : hint ? `${field}-hint` : undefined;

  return (
    <form ref={formRef} onSubmit={submit} noValidate className="space-y-8">
        <div ref={errorSummary} tabIndex={-1} aria-live="assertive">
          {formError && (
            <p role="alert" className="rounded-lg bg-[#FEE4E2] p-3 font-semibold text-[#7A271A]">
              {formError}
            </p>
          )}
        </div>

        <fieldset className="space-y-4">
          <legend className="text-xl font-bold">1. Contact</legend>
          <Field id="customerName" label="Full name" error={errors.customerName}>
            <input id="customerName" autoComplete="name" value={form.customerName}
              onChange={(e) => update("customerName", e.target.value)} className={inputClass}
              aria-invalid={Boolean(errors.customerName)} aria-describedby={described("customerName")} />
          </Field>
          <Field id="phone" label="Phone number" error={errors.phone}>
            <input id="phone" type="tel" inputMode="tel" autoComplete="tel" value={form.phone} placeholder="0803 123 4567"
              onChange={(e) => update("phone", e.target.value)} className={inputClass}
              aria-invalid={Boolean(errors.phone)} aria-describedby={described("phone")} />
          </Field>
          <Field id="whatsapp" label="WhatsApp number" error={errors.whatsapp} hint="We confirm your order here before dispatch.">
            <input id="whatsapp" type="tel" inputMode="tel" value={form.whatsapp}
              onChange={(e) => update("whatsapp", e.target.value)} className={inputClass}
              aria-invalid={Boolean(errors.whatsapp)} aria-describedby={described("whatsapp", true)} />
          </Field>
          <Field
            id="email"
            label={<>Email {paymentMethod === "paystack" ? null : <span className="font-normal text-muted">(optional)</span>}</>}
            error={errors.email}
            hint={paymentMethod === "paystack" ? "Needed for online payment." : "For your order emails."}
          >
            <input id="email" type="email" autoComplete="email" value={form.email}
              onChange={(e) => update("email", e.target.value)} className={inputClass}
              aria-invalid={Boolean(errors.email)} aria-describedby={described("email", true)} />
          </Field>
        </fieldset>

        <fieldset className="space-y-4">
          <legend className="text-xl font-bold">2. Delivery</legend>
          <AreaPicker
            options={options}
            value={form.areaId}
            unlistedText={form.areaUnlisted}
            onChange={(areaId) => update("areaId", areaId)}
            onUnlistedTextChange={(text) => update("areaUnlisted", text)}
            error={errors.areaId}
            unlistedError={errors.areaUnlisted}
          />
          <Field id="address" label="Street address" error={errors.address}>
            <input id="address" autoComplete="street-address" value={form.address}
              onChange={(e) => update("address", e.target.value)} className={inputClass}
              aria-invalid={Boolean(errors.address)} aria-describedby={described("address")} />
          </Field>
          <Field id="landmark" label={<>Nearest landmark <span className="font-normal text-muted">(optional)</span></>} error={errors.landmark}>
            <input id="landmark" value={form.landmark} placeholder="e.g. opposite the filling station"
              onChange={(e) => update("landmark", e.target.value)} className={inputClass} />
          </Field>
          <Field id="note" label={<>Delivery note <span className="font-normal text-muted">(optional)</span></>} error={errors.note}>
            <textarea id="note" rows={2} value={form.note}
              onChange={(e) => update("note", e.target.value)} className={`${inputClass} py-2`} />
          </Field>
        </fieldset>

      {/* 3. Summary (server-calculated) */}
      <section aria-labelledby="summary-title" className="rounded-2xl bg-mist p-5">
        <h2 id="summary-title" className="text-xl font-bold">3. Summary</h2>
        <div aria-live="polite" aria-busy={quoteLoading} className="mt-3 space-y-2">
          {quote && !quote.ok && <p role="alert" className="font-semibold">{quote.error}</p>}
          {quote?.ok && (
            <>
              <ul className="space-y-1">
                {quote.cart.lines.map((line) => (
                  <li key={line.productId} className="flex justify-between gap-3">
                    <span>{line.quantity} × {line.name}</span>
                    <span className="font-semibold">{formatNaira(line.lineTotalKobo)}</span>
                  </li>
                ))}
              </ul>
              <div className="flex justify-between gap-3 border-t border-white pt-2">
                <span>Delivery</span>
                <span className="text-right font-semibold">
                  {q?.unlisted
                    ? "Confirmed on WhatsApp"
                    : q?.deliveryFeeKobo != null
                      ? formatNaira(q.deliveryFeeKobo)
                      : "Choose your area"}
                </span>
              </div>
              {q?.areaLabel && (
                <p className="text-sm text-muted">
                  {q.areaLabel}.{q.deliveryTimeText ? ` Delivery time: ${q.deliveryTimeText}.` : ""}
                </p>
              )}
              <div className="flex justify-between gap-3 border-t border-white pt-2 text-lg">
                <span className="font-semibold">Total</span>
                <span className="font-extrabold">{formatNaira(q?.totalKobo ?? quote.cart.subtotalKobo)}</span>
              </div>
              {q?.unlisted && <p className="text-sm text-muted">Plus the delivery fee we confirm with you. Nothing is charged until you agree it.</p>}
              {!quote.cart.canCheckout && (
                <p role="alert" className="font-semibold text-[#B42318]">
                  Your cart has changed. <Link href="/cart">Review your cart</Link>
                </p>
              )}
            </>
          )}
          {!quote && <p className="text-muted">Loading your summary…</p>}
        </div>

      </section>

      <fieldset className="space-y-3">
        <legend className="text-xl font-bold">4. Payment</legend>
        {quote?.ok && quote.launchLabel && (
          <p className="rounded-xl bg-night p-4 text-white">
            <strong className="text-glow">This is a pre-order.</strong> You pay online now, and we deliver from{" "}
            {quote.launchLabel}. Pay on delivery starts on {quote.launchLabel}.
          </p>
        )}
        {!form.areaId && <p className="text-muted">Choose your delivery area to see payment options.</p>}
        {form.areaId && q && !codAllowed && !paystackAllowed && (
          <p className="rounded-lg bg-mist p-3">
            {quote?.ok && quote.launchLabel && !q.unlisted
              ? "Online payment isn't switched on yet, so pre-orders can't be paid here. Please chat with us on WhatsApp."
              : "Ordering to this area isn't available online yet. Please chat with us on WhatsApp."}
          </p>
        )}
        {codAllowed && (
          <label className="flex min-h-tap cursor-pointer items-start gap-3 rounded-xl border-2 border-mist p-4 has-[:checked]:border-breeze-strong">
            <input type="radio" name="paymentMethod" value="cod" checked={paymentMethod === "cod"}
              onChange={() => choosePayment("cod")} className="mt-1 h-5 w-5 accent-breeze-strong" />
            <span>
              <span className="block font-semibold">Pay on delivery (Lagos only)</span>
              <span className="text-sm text-muted">Cash or transfer to the rider when your order arrives.</span>
            </span>
          </label>
        )}
        {paystackAllowed && (
          <label className="flex min-h-tap cursor-pointer items-start gap-3 rounded-xl border-2 border-mist p-4 has-[:checked]:border-breeze-strong">
            <input type="radio" name="paymentMethod" value="paystack" checked={paymentMethod === "paystack"}
              onChange={() => choosePayment("paystack")} className="mt-1 h-5 w-5 accent-breeze-strong" />
            <span>
              <span className="block font-semibold">Pay now online with Paystack</span>
              <span className="block text-sm text-muted">
                Secure payment with Paystack. You&apos;ll go to Paystack&apos;s page, then come back here.
              </span>
              {quote?.ok && quote.paystackTestMode && (
                <span className="mt-1 block text-sm font-semibold">Test mode: no real money is taken.</span>
              )}
            </span>
          </label>
        )}
        {errors.paymentMethod && <p className="text-sm font-semibold text-[#B42318]">{errors.paymentMethod}</p>}
      </fieldset>

      <div>
        <button
          type="submit"
          disabled={submitting || !quote?.ok || !quote.cart.canCheckout}
          className="mt-5 min-h-tap w-full rounded-full bg-action px-6 text-lg font-bold text-action-ink disabled:opacity-60"
        >
          {submitting
            ? "Placing your order…"
            : quote?.ok && quote.launchLabel
              ? "Pre-order and pay"
              : paymentMethod === "paystack"
                ? "Place order and pay"
                : "Place order"}
        </button>
        <p className="mt-3 text-center text-sm text-muted">We&apos;ll confirm your order on WhatsApp before dispatch.</p>
      </div>
    </form>
  );
}
