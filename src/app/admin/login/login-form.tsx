"use client";

import { useActionState } from "react";
import { signIn, type LoginState } from "./actions";

export function LoginForm() {
  const [state, action, pending] = useActionState<LoginState, FormData>(signIn, { error: null });
  return (
    <form action={action} className="space-y-4">
      <div>
        <label htmlFor="email" className="font-semibold">Email</label>
        <input id="email" name="email" type="email" autoComplete="username" required className="mt-1 min-h-tap w-full rounded-lg border border-muted/40 bg-white px-3" />
      </div>
      <div>
        <label htmlFor="password" className="font-semibold">Password</label>
        <input id="password" name="password" type="password" autoComplete="current-password" required className="mt-1 min-h-tap w-full rounded-lg border border-muted/40 bg-white px-3" />
      </div>
      {state.error && <p role="alert" className="font-semibold text-[#B42318]">{state.error}</p>}
      <button type="submit" disabled={pending} className="min-h-tap w-full rounded-full bg-night font-bold text-white disabled:opacity-60">
        {pending ? "Signing in…" : "Sign in"}
      </button>
    </form>
  );
}
