"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { supabaseBrowser } from "@/lib/supabase/browser";

/** Live "new order" notice for the admin (Supabase Realtime, RLS applies). */
export function RealtimeOrders() {
  const router = useRouter();
  const [latest, setLatest] = useState<{ id: string; number: string } | null>(null);
  useEffect(() => {
    const supabase = supabaseBrowser();
    const channel = supabase
      .channel("admin-orders")
      .on("postgres_changes", { event: "INSERT", schema: "public", table: "orders" }, (payload) => {
        const row = payload.new as { id: string; number: string };
        setLatest({ id: row.id, number: row.number });
        router.refresh();
      })
      .on("postgres_changes", { event: "UPDATE", schema: "public", table: "orders" }, () => router.refresh())
      .subscribe();
    return () => {
      supabase.removeChannel(channel);
    };
  }, [router]);
  if (!latest) return null;
  return (
    <div role="status" className="fixed inset-x-4 bottom-4 z-50 mx-auto flex max-w-md items-center justify-between gap-3 rounded-xl bg-night p-4 text-white shadow-lg">
      <span className="font-semibold">New order {latest.number}</span>
      <span className="flex gap-3">
        <Link href={`/admin/orders/${latest.id}`} className="font-bold text-glow">Open</Link>
        <button type="button" onClick={() => setLatest(null)} className="underline">Dismiss</button>
      </span>
    </div>
  );
}
