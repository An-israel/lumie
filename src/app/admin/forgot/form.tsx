"use client";

import { useActionState } from "react";
import { requestReset, type ForgotState } from "./actions";

export function ForgotForm() {
  const [state, action, pending] = useActionState<ForgotState, FormData>(requestReset, { done: false, error: null });
  if (state.done) return <p role="status" className="rounded-lg bg-white p-4">If that email has an admin account, a reset link is on its way. It expires in 1 hour.</p>;
  return (
    <form action={action} className="space-y-4">
      <div>
        <label htmlFor="email" className="font-semibold">Email</label>
        <input id="email" name="email" type="email" autoComplete="username" required className="mt-1 min-h-tap w-full rounded-lg border border-muted/40 bg-white px-3" />
      </div>
      {state.error && <p role="alert" className="font-semibold text-[#B42318]">{state.error}</p>}
      <button type="submit" disabled={pending} className="min-h-tap w-full rounded-full bg-night font-bold text-white disabled:opacity-60">
        {pending ? "Sending…" : "Send reset link"}
      </button>
    </form>
  );
}
