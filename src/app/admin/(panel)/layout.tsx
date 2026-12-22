import Link from "next/link";
import { Suspense } from "react";
import { AdminNav } from "@/components/admin/nav";
import { RealtimeOrders } from "@/components/admin/realtime-orders";
import { requireStaff } from "@/lib/admin/session";
import { isPaystackTestMode } from "@/lib/env";
import { signOut } from "../login/actions";

async function Shell({ children }: { children: React.ReactNode }) {
  const session = await requireStaff();
  const testMode = isPaystackTestMode();
  return (
    <>
      {testMode && (
        <p className="bg-glow px-4 py-2 text-center font-bold text-night">TEST MODE: Paystack test keys, no real money.</p>
      )}
      <header className="flex items-center justify-between gap-3 bg-night px-4 py-3 text-white">
        <Link href="/admin" className="text-lg font-extrabold text-white no-underline">Lumie admin</Link>
        <div className="flex items-center gap-3 text-sm">
          <span>{session.name} · {session.role === "owner" ? "Owner" : "Staff"}</span>
          <form action={signOut}><button type="submit" className="underline">Sign out</button></form>
        </div>
      </header>
      <div className="mx-auto grid max-w-7xl gap-4 px-4 py-4 lg:grid-cols-[13rem_1fr]">
        <aside className="lg:sticky lg:top-4 lg:self-start">
          <AdminNav isOwner={session.role === "owner"} />
        </aside>
        <main id="main" className="min-w-0">{children}</main>
      </div>
      <RealtimeOrders />
    </>
  );
}

export default function PanelLayout({ children }: LayoutProps<"/admin">) {
  return (
    <Suspense fallback={<p className="p-6 text-muted">Loading…</p>}>
      <Shell>{children}</Shell>
    </Suspense>
  );
}
