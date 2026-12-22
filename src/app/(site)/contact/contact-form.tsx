"use client";

import { useActionState, useState } from "react";
import { sendContactMessage, type ContactState } from "./actions";

const inputClass = "mt-1 min-h-tap w-full rounded-lg border border-muted/40 bg-white px-3 text-base";

export function ContactForm() {
  const [state, action, pending] = useActionState<ContactState, FormData>(sendContactMessage, { status: "idle" });
  // Controlled inputs: React resets uncontrolled form fields after an action,
  // which would wipe the customer's message when a field needs fixing.
  const [values, setValues] = useState({ name: "", phone: "", email: "", message: "" });
  const bind = (field: keyof typeof values) => ({
    value: values[field],
    onChange: (event: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) =>
      setValues((previous) => ({ ...previous, [field]: event.target.value })),
  });
  // When the visitor first touched the form; used server-side to spot bots
  // that submit instantly. Kept in state (set on first focus, not during
  // render, so the page can still be prerendered); a plain DOM value would be
  // reset by re-renders while the customer types.
  const [startedAt, setStartedAt] = useState<number | null>(null);
  const markStarted = () => setStartedAt((value) => value ?? Date.now());

  if (state.status === "sent") {
    return (
      <p role="status" className="rounded-2xl bg-mist p-5 font-semibold">
        Thank you. Your message has reached us and we&apos;ll reply soon.
      </p>
    );
  }

  const error = (field: keyof NonNullable<ContactState["fieldErrors"]>) =>
    state.fieldErrors?.[field] ? (
      <p id={`${field}-error`} className="mt-1 text-sm font-semibold text-[#B42318]">
        {state.fieldErrors[field]}
      </p>
    ) : null;

  return (
    <form action={action} onFocusCapture={markStarted} className="space-y-4" noValidate>
      {state.status === "error" && state.message && (
        <p role="alert" className="rounded-lg bg-[#FEE4E2] p-3 font-semibold text-[#7A271A]">
          {state.message}
        </p>
      )}
      <div>
        <label htmlFor="name" className="font-semibold">Name</label>
        <input id="name" name="name" {...bind("name")} autoComplete="name" required className={inputClass}
          aria-invalid={Boolean(state.fieldErrors?.name)} aria-describedby={state.fieldErrors?.name ? "name-error" : undefined} />
        {error("name")}
      </div>
      <div>
        <label htmlFor="phone" className="font-semibold">Phone number</label>
        <input id="phone" name="phone" {...bind("phone")} type="tel" inputMode="tel" autoComplete="tel" className={inputClass}
          aria-invalid={Boolean(state.fieldErrors?.phone)} aria-describedby={state.fieldErrors?.phone ? "phone-error" : undefined} />
        {error("phone")}
      </div>
      <div>
        <label htmlFor="email" className="font-semibold">Email <span className="font-normal text-muted">(optional)</span></label>
        <input id="email" name="email" {...bind("email")} type="email" autoComplete="email" className={inputClass}
          aria-invalid={Boolean(state.fieldErrors?.email)} aria-describedby={state.fieldErrors?.email ? "email-error" : undefined} />
        {error("email")}
      </div>
      <div>
        <label htmlFor="message" className="font-semibold">Message</label>
        <textarea id="message" name="message" {...bind("message")} rows={5} required className={`${inputClass} py-2`}
          aria-invalid={Boolean(state.fieldErrors?.message)} aria-describedby={state.fieldErrors?.message ? "message-error" : undefined} />
        {error("message")}
      </div>
      {/* Honeypot: hidden from people and screen readers; bots fill it in. */}
      <div aria-hidden="true" className="absolute left-[-10000px] h-px w-px overflow-hidden">
        <label htmlFor="website">Website</label>
        <input id="website" name="website" tabIndex={-1} autoComplete="off" />
      </div>
      <input type="hidden" name="startedAt" value={startedAt ?? ""} readOnly />
      <button type="submit" disabled={pending}
        className="min-h-tap w-full rounded-full bg-night px-6 font-bold text-white disabled:opacity-60">
        {pending ? "Sending…" : "Send message"}
      </button>
    </form>
  );
}
