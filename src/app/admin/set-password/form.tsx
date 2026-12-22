"use client";

import { useActionState } from "react";
import { setPassword, type PasswordState } from "./actions";

export function SetPasswordForm() {
  const [state, action, pending] = useActionState<PasswordState, FormData>(setPassword, { error: null });
  return (
    <form action={action} className="space-y-4">
      <div>
        <label htmlFor="password" className="font-semibold">New password</label>
        <input id="password" name="password" type="password" autoComplete="new-password" minLength={10} required className="mt-1 min-h-tap w-full rounded-lg border border-muted/40 bg-white px-3" />
        <p className="mt-1 text-sm text-muted">At least 10 characters. A short sentence is easy to remember.</p>
      </div>
      <div>
        <label htmlFor="confirm" className="font-semibold">Type it again</label>
        <input id="confirm" name="confirm" type="password" autoComplete="new-password" minLength={10} required className="mt-1 min-h-tap w-full rounded-lg border border-muted/40 bg-white px-3" />
      </div>
      {state.error && <p role="alert" className="font-semibold text-[#B42318]">{state.error}</p>}
      <button type="submit" disabled={pending} className="min-h-tap w-full rounded-full bg-night font-bold text-white disabled:opacity-60">
        {pending ? "Saving…" : "Save password"}
      </button>
    </form>
  );
}
