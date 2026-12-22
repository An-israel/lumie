"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { supabaseBrowser } from "@/lib/supabase/browser";

/**
 * Live "new order" notice for the admin (Supabase Realtime, RLS applies).
 * Only new orders refresh the page, so forms being filled in aren't disturbed.
 */
export function RealtimeOrders() {
  const router = useRouter();
  const [latest, setLatest] = useState<{ id: string; number: string } | null>(null);
  const [status, setStatus] = useState("connecting");
  useEffect(() => {
    const supabase = supabaseBrowser();
    let channel: ReturnType<typeof supabase.channel> | null = null;
    let stopped = false;
    (async () => {
      // Join with the signed-in user's token; joining as a visitor would make
      // row-level security hide every order from the live feed.
      const { data } = await supabase.auth.getSession();
      if (stopped) return;
      if (!data.session) return setStatus("signed_out");
      await supabase.realtime.setAuth(data.session.access_token);
      channel = supabase
        .channel("admin-orders")
        .on("postgres_changes", { event: "INSERT", schema: "public", table: "orders" }, (payload) => {
          const row = payload.new as { id: string; number: string; status: string };
          if (row.status === "awaiting_payment") return; // not an order to act on until paid
          setLatest({ id: row.id, number: row.number });
          router.refresh();
        })
        .subscribe((state, error) => {
          setStatus(state);
          if (error) console.error("realtime:", state, error.message);
        });
    })();
    return () => {
      stopped = true;
      if (channel) supabase.removeChannel(channel);
    };
  }, [router]);
  const marker = <span hidden data-testid="realtime" data-status={status} />;
  if (!latest) return marker;
  return (
    <>
    {marker}
    <div role="status" className="fixed inset-x-4 bottom-4 z-50 mx-auto flex max-w-md items-center justify-between gap-3 rounded-xl bg-night p-4 text-white shadow-lg">
      <span className="font-semibold">New order {latest.number}</span>
      <span className="flex gap-3">
        <Link href={`/admin/orders/${latest.id}`} className="font-bold text-glow">Open</Link>
        <button type="button" onClick={() => setLatest(null)} className="underline">Dismiss</button>
      </span>
    </div>
    </>
  );
}
