"use client";

import { useActionState, useState } from "react";
import { PayAgainButton } from "@/components/checkout/pay-again-button";
import { CUSTOMER_TIMELINE } from "@/lib/orders/status";
import { trackOrder, type TrackState } from "./actions";

const inputClass = "mt-1 min-h-tap w-full rounded-lg border border-muted/40 bg-white px-3 text-base";
const when = new Intl.DateTimeFormat("en-NG", { dateStyle: "medium", timeStyle: "short", timeZone: "Africa/Lagos" });

export function TrackForm() {
  const [state, action, pending] = useActionState<TrackState, FormData>(trackOrder, { status: "idle" });
  // Controlled inputs: React resets uncontrolled form fields after an action,
  // which would make a customer retype everything to correct one field.
  const [number, setNumber] = useState("");
  const [phone, setPhone] = useState("");

  return (
    <div>
      <form action={action} className="space-y-4">
        <div>
          <label htmlFor="number" className="font-semibold">Order number</label>
          <input id="number" name="number" placeholder="LUM-000123" autoCapitalize="characters" className={inputClass} required
            value={number} onChange={(e) => setNumber(e.target.value)} />
        </div>
        <div>
          <label htmlFor="phone" className="font-semibold">Phone number you ordered with</label>
          <input id="phone" name="phone" type="tel" inputMode="tel" autoComplete="tel" className={inputClass} required
            value={phone} onChange={(e) => setPhone(e.target.value)} />
        </div>
        <button type="submit" disabled={pending} className="min-h-tap w-full rounded-full bg-night px-6 font-bold text-white disabled:opacity-60">
          {pending ? "Checking…" : "Track order"}
        </button>
      </form>

      <div aria-live="polite" className="mt-8">
        {state.status === "error" && <p role="alert" className="rounded-lg bg-mist p-4 font-semibold">{state.message}</p>}
        {state.status === "found" && (
          <section aria-labelledby="timeline-title">
            <h2 id="timeline-title" className="text-xl font-bold">Order {state.number}</h2>
            {state.awaitingPayment && (
              <div className="mt-3 space-y-3 rounded-lg bg-mist p-4">
                <p className="font-semibold">We haven&apos;t received your payment for this order yet.</p>
                <PayAgainButton number={state.number} phone={phone} />
              </div>
            )}
            {state.stage === "Cancelled" ? (
              <p className="mt-3 rounded-lg bg-mist p-4 font-semibold">This order was cancelled. Chat with us on WhatsApp if you have questions.</p>
            ) : (
              <ol className="mt-4 space-y-3">
                {CUSTOMER_TIMELINE.map((stage, index) => {
                  const reached = CUSTOMER_TIMELINE.indexOf(state.stage as (typeof CUSTOMER_TIMELINE)[number]) >= index;
                  const event = state.events.find((e) => e.stage === stage);
                  return (
                    <li key={stage} className="flex items-center gap-3">
                      <span
                        className={`flex h-8 w-8 items-center justify-center rounded-full text-sm font-bold ${reached ? "bg-action text-action-ink" : "bg-mist text-muted"}`}
                        aria-hidden="true"
                      >
                        {reached ? "✓" : index + 1}
                      </span>
                      <span className={reached ? "font-semibold" : "text-muted"}>
                        {stage}
                        <span className="sr-only">{reached ? " (done)" : " (not yet)"}</span>
                        {event && <span className="block text-sm font-normal text-muted">{when.format(new Date(event.at))}</span>}
                      </span>
                    </li>
                  );
                })}
              </ol>
            )}
          </section>
        )}
      </div>
    </div>
  );
}
