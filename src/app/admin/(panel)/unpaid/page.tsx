import type { Metadata } from "next";
import Link from "next/link";
import { Card, PageTitle, Pager, formatWhen } from "@/components/admin/ui";
import { requireStaff } from "@/lib/admin/session";
import { formatNaira } from "@/lib/money";
import { supabaseServer } from "@/lib/supabase/server";
import { whatsappLink } from "@/lib/whatsapp";

export const metadata: Metadata = { title: "Didn't pay" };
const PAGE_SIZE = 30;
const daysAgo = (days: number) => new Date(Date.now() - days * 24 * 3600 * 1000).toISOString();
const nowMs = () => Date.now();
const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) ?? "";

type Row = {
  id: string; number: string; customer_name: string; phone: string; whatsapp: string | null; email: string | null;
  total_kobo: number; status: string; payment_status: string; created_at: string; expires_at: string | null;
  order_items: { name_snapshot: string; quantity: number }[];
};

/**
 * Buyers who filled in checkout and went to Paystack but didn't finish paying
 * (still paying, failed, or the time to pay ran out). Every order is paid
 * online, so these orders never reach the normal Orders list: this page is
 * where staff follow them up on WhatsApp.
 */
export default async function UnpaidPage({ searchParams }: PageProps<"/admin/unpaid">) {
  await requireStaff();
  const q = await searchParams;
  const page = Math.max(1, Number(one(q.page)) || 1);
  const supabase = await supabaseServer();
  const since = daysAgo(30);
  const { data, error } = await supabase
    .from("orders")
    .select("id, number, customer_name, phone, whatsapp, email, total_kobo, status, payment_status, created_at, expires_at, order_items(name_snapshot, quantity)")
    .eq("payment_method", "paystack")
    .in("payment_status", ["awaiting_payment", "failed", "expired"])
    .gte("created_at", since)
    .order("created_at", { ascending: false })
    .range((page - 1) * PAGE_SIZE, page * PAGE_SIZE);
  const rows = (data ?? []) as unknown as Row[];
  const now = nowMs();

  const state = (r: Row) =>
    r.payment_status === "failed" ? "Payment failed"
      : r.payment_status === "expired" || r.status === "cancelled" ? "Didn't pay in time"
        : r.expires_at && new Date(r.expires_at).getTime() > now ? "Still on the payment page"
          : "Didn't pay";

  return (
    <div className="space-y-4">
      <PageTitle>Didn&apos;t pay</PageTitle>
      <p className="text-muted">
        People who filled in their details at checkout and went to Paystack, but didn&apos;t finish paying (last 30 days,
        newest first). Message them on WhatsApp to help them finish. Their stock is released once the time to pay runs out.
      </p>
      <Card>
        {error ? <p>Couldn&apos;t load the list. Reload the page.</p> : rows.length === 0 ? (
          <p className="text-muted">Nobody so far.</p>
        ) : (
          <ul className="divide-y divide-mist">
            {rows.slice(0, PAGE_SIZE).map((r) => {
              const items = r.order_items.map((i) => `${i.quantity} × ${i.name_snapshot}`).join(", ");
              const firstName = r.customer_name.split(" ")[0];
              const wa = whatsappLink(r.whatsapp || r.phone,
                `Hi ${firstName}, this is Lumie. We saw you started an order (${items}, total ${formatNaira(r.total_kobo)}) but the payment didn't go through. Would you like help finishing it?`);
              return (
                <li key={r.id} className="flex flex-wrap items-start justify-between gap-3 py-3">
                  <div className="min-w-0">
                    <p className="font-semibold">
                      {r.customer_name} · <Link href={`/admin/orders/${r.id}`}>{r.number}</Link>
                    </p>
                    <p className="text-sm">{items}</p>
                    <p className="text-sm text-muted">
                      {formatNaira(r.total_kobo)} · {formatWhen(r.created_at)} · <strong>{state(r)}</strong>
                    </p>
                    <p className="text-sm text-muted">
                      <a href={`tel:${r.phone}`}>{r.phone}</a>{r.email ? <> · <a href={`mailto:${r.email}`}>{r.email}</a></> : null}
                    </p>
                  </div>
                  {wa && (
                    <a href={wa} target="_blank" rel="noopener" className="min-h-tap inline-flex items-center rounded-full bg-[#25D366] px-4 font-semibold text-night no-underline">
                      Message on WhatsApp
                    </a>
                  )}
                </li>
              );
            })}
          </ul>
        )}
        <Pager page={page} hasMore={rows.length > PAGE_SIZE} makeHref={(p) => `/admin/unpaid?page=${p}`} />
      </Card>
    </div>
  );
}
