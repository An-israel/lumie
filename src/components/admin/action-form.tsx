"use client";

import { useActionState, useRef, type ReactNode } from "react";
import type { ActionResult } from "@/lib/admin/action";

/**
 * A form posting to an admin server action, showing its result. With
 * `confirm`, asks before submitting (destructive or owner-level changes).
 */
export function ActionForm({
  action,
  children,
  confirm,
  className,
  submitLabel,
  submitClassName,
  pendingLabel = "Saving…",
}: {
  action: (state: ActionResult, form: FormData) => Promise<ActionResult>;
  children?: ReactNode;
  confirm?: string;
  className?: string;
  submitLabel: string;
  submitClassName?: string;
  pendingLabel?: string;
}) {
  const [state, formAction, pending] = useActionState(action, { ok: true, message: "" });
  const ref = useRef<HTMLFormElement>(null);
  return (
    <form
      ref={ref}
      action={formAction}
      className={className ?? "space-y-3"}
      onSubmit={(event) => {
        if (confirm && !window.confirm(confirm)) event.preventDefault();
      }}
    >
      {children}
      <div className="flex flex-wrap items-center gap-3">
        <button
          type="submit"
          disabled={pending}
          className={submitClassName ?? "min-h-tap rounded-full bg-night px-5 font-bold text-white disabled:opacity-60"}
        >
          {pending ? pendingLabel : submitLabel}
        </button>
        <span role="status" aria-live="polite" className={state.ok ? "text-sm font-semibold text-[#067647]" : "text-sm font-semibold text-[#B42318]"}>
          {!pending && state.message}
        </span>
      </div>
    </form>
  );
}
