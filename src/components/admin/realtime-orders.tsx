"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { supabaseBrowser } from "@/lib/supabase/browser";

type Notice = { key: string; text: string; href: string; tone: "info" | "good" | "warn" };

/**
 * Live notices for the admin (Supabase Realtime over WebSockets, RLS
 * applies): new orders, payments received, payment problems and contact
 * messages. Only new orders refresh the page, so forms being filled in
 * aren't disturbed. If the socket drops, the client reconnects by itself;
 * the pages themselves always show current data when opened.
 */
export function RealtimeOrders() {
  const router = useRouter();
  const [notices, setNotices] = useState<Notice[]>([]);
  const [status, setStatus] = useState("connecting");
  useEffect(() => {
    const supabase = supabaseBrowser();
    let channel: ReturnType<typeof supabase.channel> | null = null;
    let stopped = false;
    const push = (notice: Notice) =>
      setNotices((current) => [notice, ...current.filter((n) => n.key !== notice.key)].slice(0, 3));
    (async () => {
      // Join with the signed-in user's token; joining as a visitor would make
      // row-level security hide every row from the live feed.
      const { data } = await supabase.auth.getSession();
      if (stopped) return;
      if (!data.session) return setStatus("signed_out");
      await supabase.realtime.setAuth(data.session.access_token);
      channel = supabase
        .channel("admin-live")
        .on("postgres_changes", { event: "INSERT", schema: "public", table: "orders" }, (payload) => {
          const row = payload.new as { id: string; number: string; status: string };
          if (row.status === "awaiting_payment") return; // not an order to act on until paid
          push({ key: `order:${row.id}`, text: `New order ${row.number}`, href: `/admin/orders/${row.id}`, tone: "info" });
          router.refresh();
        })
        .on("postgres_changes", { event: "UPDATE", schema: "public", table: "payments" }, (payload) => {
          const row = payload.new as { id: string; order_id: string; status: string };
          const before = payload.old as { status?: string };
          if (row.status === before.status) return;
          if (row.status === "success") {
            // Every order is paid online, so a paid order is the new order to act on.
            void supabase.from("orders").select("number").eq("id", row.order_id).maybeSingle().then(({ data: order }) => {
              push({
                key: `pay:${row.id}`,
                text: order?.number ? `New order ${order.number} (paid)` : "New order (paid)",
                href: `/admin/orders/${row.order_id}`,
                tone: "good",
              });
              router.refresh();
            });
          }
          if (row.status === "failed")
            push({ key: `pay:${row.id}`, text: "A payment failed", href: `/admin/orders/${row.order_id}`, tone: "warn" });
        })
        .on("postgres_changes", { event: "INSERT", schema: "public", table: "reconciliation_flags" }, (payload) => {
          const row = payload.new as { id: string };
          push({ key: `flag:${row.id}`, text: "Payment problem to review", href: "/admin/payments#flags", tone: "warn" });
        })
        .on("postgres_changes", { event: "INSERT", schema: "public", table: "contact_messages" }, (payload) => {
          const row = payload.new as { id: string };
          push({ key: `msg:${row.id}`, text: "New contact message", href: "/admin/messages", tone: "info" });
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
  if (notices.length === 0) return marker;
  return (
    <>
      {marker}
      <div className="fixed inset-x-4 bottom-4 z-50 mx-auto flex max-w-md flex-col gap-2">
        {notices.map((notice) => (
          <div key={notice.key} role="status"
            className={`flex items-center justify-between gap-3 rounded-xl p-4 shadow-lg ${notice.tone === "warn" ? "bg-glow text-night" : "bg-night text-white"}`}>
            <span className="font-semibold">{notice.text}</span>
            <span className="flex gap-3">
              <Link href={notice.href} className={`font-bold ${notice.tone === "warn" ? "text-night underline" : "text-glow"}`}>Open</Link>
              <button type="button" onClick={() => setNotices((current) => current.filter((n) => n.key !== notice.key))} className="underline">
                Dismiss
              </button>
            </span>
          </div>
        ))}
      </div>
    </>
  );
}
