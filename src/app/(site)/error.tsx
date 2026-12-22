"use client";

import Link from "next/link";

export default function ErrorPage({ reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <div className="mx-auto flex max-w-xl flex-col items-center gap-5 px-4 py-20 text-center">
      <h1 className="text-3xl font-extrabold">Something went wrong</h1>
      <p className="text-muted">Please try again. If it keeps happening, chat with us on WhatsApp and we&apos;ll help you order.</p>
      <button type="button" onClick={reset} className="min-h-tap rounded-full bg-night px-6 font-bold text-white">
        Try again
      </button>
      <Link href="/fan/rechargeable-table-fan#order" className="inline-flex min-h-tap items-center rounded-full bg-action px-8 text-lg font-bold text-action-ink no-underline">
        Order now
      </Link>
      <Link href="/contact" className="font-semibold">Chat with us on WhatsApp</Link>
    </div>
  );
}
