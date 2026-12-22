import Link from "next/link";
import type { ReactNode } from "react";

export const inputClass = "mt-1 min-h-tap w-full rounded-lg border border-muted/40 bg-white px-3";
export const smallButton = "min-h-tap rounded-full border-2 border-night px-4 font-semibold disabled:opacity-60";
export const dangerButton = "min-h-tap rounded-full bg-[#B42318] px-5 font-bold text-white disabled:opacity-60";

export function PageTitle({ children, actions }: { children: ReactNode; actions?: ReactNode }) {
  return (
    <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
      <h1 className="text-2xl font-extrabold">{children}</h1>
      {actions}
    </div>
  );
}

export function Card({ title, children, className = "" }: { title?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <section className={`rounded-2xl bg-white p-4 shadow-sm ${className}`}>
      {title && <h2 className="mb-3 text-lg font-bold">{title}</h2>}
      {children}
    </section>
  );
}

export function Stat({ label, value, href, tone }: { label: string; value: ReactNode; href?: string; tone?: "warn" }) {
  const body = (
    <div className={`rounded-2xl bg-white p-4 shadow-sm ${tone === "warn" ? "ring-2 ring-glow" : ""}`}>
      <p className="text-sm text-muted">{label}</p>
      <p className="mt-1 text-2xl font-extrabold">{value}</p>
    </div>
  );
  return href ? <Link href={href} className="block no-underline">{body}</Link> : body;
}

export function Field({ label, name, defaultValue, type = "text", hint, required, readOnly, scope, ...rest }: {
  label: ReactNode; name: string; defaultValue?: string | number | null; type?: string; hint?: string; required?: boolean; readOnly?: boolean;
  /** Makes the id unique when the same form repeats on a page. */
  scope?: string;
} & Omit<React.InputHTMLAttributes<HTMLInputElement>, "defaultValue">) {
  const id = `f-${scope ? `${scope}-` : ""}${name}`;
  return (
    <div>
      <label htmlFor={id} className="font-semibold">{label}</label>
      <input id={id} name={name} type={type} defaultValue={defaultValue ?? ""} required={required} readOnly={readOnly}
        aria-describedby={hint ? `${id}-hint` : undefined} className={`${inputClass} ${readOnly ? "bg-mist" : ""}`} {...rest} />
      {hint && <p id={`${id}-hint`} className="mt-1 text-sm text-muted">{hint}</p>}
    </div>
  );
}

export function Pager({ page, hasMore, makeHref }: { page: number; hasMore: boolean; makeHref: (page: number) => string }) {
  return (
    <nav aria-label="Pages" className="mt-4 flex items-center justify-between">
      {page > 1 ? <Link href={makeHref(page - 1)}>← Newer</Link> : <span />}
      <span className="text-sm text-muted">Page {page}</span>
      {hasMore ? <Link href={makeHref(page + 1)}>Older →</Link> : <span />}
    </nav>
  );
}

const STATUS_TONE: Record<string, string> = {
  awaiting_payment: "bg-mist text-muted",
  pending_fee: "bg-glow text-night",
  pending_confirmation: "bg-glow text-night",
  confirmed: "bg-[#D1E9FF] text-night",
  dispatched: "bg-[#D1E9FF] text-night",
  delivered: "bg-[#D1FADF] text-night",
  cancelled: "bg-[#FEE4E2] text-[#7A271A]",
  cancelled_no_response: "bg-[#FEE4E2] text-[#7A271A]",
};
export const STATUS_LABEL: Record<string, string> = {
  awaiting_payment: "Awaiting payment",
  pending_fee: "Needs fee",
  pending_confirmation: "To confirm",
  confirmed: "Confirmed",
  dispatched: "Dispatched",
  delivered: "Delivered",
  cancelled: "Cancelled",
  cancelled_no_response: "No response",
};
export function StatusBadge({ status }: { status: string }) {
  return <span className={`inline-block rounded-full px-2 py-0.5 text-sm font-semibold ${STATUS_TONE[status] ?? "bg-mist"}`}>{STATUS_LABEL[status] ?? status}</span>;
}

export function OwnerOnly() {
  return (
    <Card>
      <p className="font-semibold">Only the owner can open this page.</p>
    </Card>
  );
}

export const when = new Intl.DateTimeFormat("en-NG", { dateStyle: "medium", timeStyle: "short", timeZone: "Africa/Lagos" });
export const formatWhen = (iso: string | null | undefined) => (iso ? when.format(new Date(iso)) : "—");
