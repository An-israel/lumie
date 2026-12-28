import type { Metadata } from "next";
import Link from "next/link";
import { inputClass, PageTitle, Pager, StatusBadge, STATUS_LABEL, formatWhen } from "@/components/admin/ui";
import { requireStaff } from "@/lib/admin/session";
import { formatNaira } from "@/lib/money";
import { ORDER_STATUSES } from "@/lib/orders/status";
import { supabaseServer } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "Orders" };

const PAGE_SIZE = 25;
const BOARD: { status: string; label: string }[] = [
  { status: "pending_fee", label: "Needs fee" },
  { status: "pending_confirmation", label: "To confirm" },
  { status: "confirmed", label: "To dispatch" },
  { status: "dispatched", label: "Out for delivery" },
  { status: "delivered", label: "Delivered (cash to record)" },
];

type Row = {
  id: string; number: string; customer_name: string; phone: string; status: string; payment_method: string; payment_status: string;
  total_kobo: number; created_at: string; area_unlisted_text: string | null;
  delivery_areas: { name: string; delivery_zones: { name: string } | null } | null;
};

const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) ?? "";

export default async function OrdersPage({ searchParams }: PageProps<"/admin/orders">) {
  await requireStaff();
  const q = await searchParams;
  const view = one(q.view) === "board" ? "board" : "table";
  const status = one(q.status);
  const payment = one(q.payment);
  const method = one(q.method);
  const zone = one(q.zone);
  const from = one(q.from);
  const to = one(q.to);
  const search = one(q.q).slice(0, 60);
  const page = Math.max(1, Number(one(q.page)) || 1);

  const supabase = await supabaseServer();
  const { data: zones } = await supabase.from("delivery_zones").select("id, name").order("sort_order");

  const select = `id, number, customer_name, phone, status, payment_method, payment_status, total_kobo, created_at, area_unlisted_text,
    delivery_areas${zone ? "!inner" : ""}(name, delivery_zones(name))`;
  let query = supabase.from("orders").select(select);
  if (view === "board") {
    query = query.in("status", BOARD.map((b) => b.status));
  } else if (status && (ORDER_STATUSES as readonly string[]).includes(status)) {
    query = query.eq("status", status);
  } else if (!status) {
    query = query.neq("status", "awaiting_payment");
  }
  if (payment) query = query.eq("payment_status", payment);
  if (method === "cod" || method === "paystack") query = query.eq("payment_method", method);
  if (zone) query = query.eq("delivery_areas.zone_id", zone);
  if (/^\d{4}-\d{2}-\d{2}$/.test(from)) query = query.gte("created_at", `${from}T00:00:00+01:00`);
  if (/^\d{4}-\d{2}-\d{2}$/.test(to)) query = query.lte("created_at", `${to}T23:59:59+01:00`);
  if (search) {
    const s = search.replace(/[,()%]/g, "");
    query = query.or(`number.ilike.%${s}%,customer_name.ilike.%${s}%,phone.ilike.%${s.replace(/^0/, "")}%`);
  }
  query = query.order("created_at", { ascending: view === "board" });
  const { data, error } = view === "board" ? await query.limit(300) : await query.range((page - 1) * PAGE_SIZE, page * PAGE_SIZE);
  const rows = (data ?? []) as unknown as Row[];
  const shown = view === "board" ? rows : rows.slice(0, PAGE_SIZE);

  const params = new URLSearchParams(
    Object.entries({ view: view === "board" ? "board" : "", status, payment, method, zone, from, to, q: search }).filter(([, v]) => v) as [string, string][],
  );
  const makeHref = (p: number) => {
    const next = new URLSearchParams(params);
    next.set("page", String(p));
    return `/admin/orders?${next}`;
  };
  const viewHref = (v: string) => {
    const next = new URLSearchParams(params);
    if (v === "board") next.set("view", "board"); else next.delete("view");
    return `/admin/orders?${next}`;
  };
  const area = (r: Row) => r.delivery_areas?.name ?? `${r.area_unlisted_text} (unlisted)`;

  return (
    <div>
      <PageTitle
        actions={
          <div className="flex gap-2" role="group" aria-label="View">
            <Link href={viewHref("table")} aria-current={view === "table" ? "page" : undefined} className="min-h-tap rounded-full px-4 py-3 font-semibold aria-[current=page]:bg-night aria-[current=page]:text-white">Table</Link>
            <Link href={viewHref("board")} aria-current={view === "board" ? "page" : undefined} className="min-h-tap rounded-full px-4 py-3 font-semibold aria-[current=page]:bg-night aria-[current=page]:text-white">Board</Link>
          </div>
        }
      >
        Orders
      </PageTitle>
      <p className="text-sm text-muted">Shows paid orders. People who started checkout but didn&apos;t pay are under <Link href="/admin/unpaid">Didn&apos;t pay</Link>.</p>

      <form className="mb-4 grid grid-cols-2 gap-3 rounded-2xl bg-white p-4 md:grid-cols-4 lg:grid-cols-7" role="search">
        {view === "board" && <input type="hidden" name="view" value="board" />}
        <label className="col-span-2 font-semibold lg:col-span-2">Search
          <input name="q" defaultValue={search} placeholder="Number, name or phone" className={inputClass} />
        </label>
        {view === "table" && (
          <label className="font-semibold">Status
            <select name="status" defaultValue={status} className={inputClass}>
              <option value="">All placed</option>
              {ORDER_STATUSES.map((s) => <option key={s} value={s}>{STATUS_LABEL[s]}</option>)}
            </select>
          </label>
        )}
        <label className="font-semibold">Payment
          <select name="method" defaultValue={method} className={inputClass}>
            <option value="">Any</option>
            <option value="cod">Pay on delivery</option>
            <option value="paystack">Paystack</option>
          </select>
        </label>
        <label className="font-semibold">Zone
          <select name="zone" defaultValue={zone} className={inputClass}>
            <option value="">Any</option>
            {(zones ?? []).map((z) => <option key={z.id} value={z.id}>{z.name}</option>)}
          </select>
        </label>
        <label className="font-semibold">From<input type="date" name="from" defaultValue={from} className={inputClass} /></label>
        <label className="font-semibold">To<input type="date" name="to" defaultValue={to} className={inputClass} /></label>
        {payment && <input type="hidden" name="payment" value={payment} />}
        <div className="col-span-2 flex items-end gap-3 md:col-span-4 lg:col-span-7">
          <button type="submit" className="min-h-tap rounded-full bg-night px-5 font-bold text-white">Filter</button>
          <Link href={view === "board" ? "/admin/orders?view=board" : "/admin/orders"}>Clear</Link>
        </div>
      </form>

      {error && <p role="alert">Couldn&apos;t load orders. Reload the page.</p>}

      {view === "board" ? (
        <div className="flex gap-3 overflow-x-auto pb-3">
          {BOARD.map((col) => {
            const cards = shown.filter((r) => r.status === col.status && (col.status !== "delivered" || (r.payment_method === "cod" && r.payment_status === "cod_pending")));
            return (
              <section key={col.status} aria-label={col.label} className="w-72 shrink-0 rounded-2xl bg-white/60 p-3">
                <h2 className="mb-2 font-bold">{col.label} <span className="text-muted">({cards.length})</span></h2>
                <ul className="space-y-2">
                  {cards.map((r) => (
                    <li key={r.id}>
                      <Link href={`/admin/orders/${r.id}`} className="block rounded-xl bg-white p-3 no-underline shadow-sm">
                        <span className="flex justify-between font-bold"><span>{r.number}</span><span>{formatNaira(r.total_kobo)}</span></span>
                        <span className="block">{r.customer_name}</span>
                        <span className="block text-sm text-muted">{area(r)} · {r.payment_method === "cod" ? "Pay on delivery" : "Paystack"}</span>
                      </Link>
                    </li>
                  ))}
                </ul>
              </section>
            );
          })}
        </div>
      ) : (
        <>
          {shown.length === 0 ? (
            <p className="rounded-2xl bg-white p-4">No orders match.</p>
          ) : (
            <>
              <ul className="space-y-2 md:hidden">
                {shown.map((r) => (
                  <li key={r.id}>
                    <Link href={`/admin/orders/${r.id}`} className="block rounded-xl bg-white p-3 no-underline">
                      <span className="flex justify-between font-bold"><span>{r.number}</span><span>{formatNaira(r.total_kobo)}</span></span>
                      <span className="block">{r.customer_name} · {area(r)}</span>
                      <span className="mt-1 flex items-center justify-between text-sm"><StatusBadge status={r.status} /><span className="text-muted">{formatWhen(r.created_at)}</span></span>
                    </Link>
                  </li>
                ))}
              </ul>
              <table className="hidden w-full overflow-hidden rounded-2xl bg-white text-left md:table">
                <thead className="bg-night text-white">
                  <tr><th className="p-3">Order</th><th className="p-3">Customer</th><th className="p-3">Area</th><th className="p-3">Payment</th><th className="p-3">Status</th><th className="p-3 text-right">Total</th><th className="p-3">Placed</th></tr>
                </thead>
                <tbody>
                  {shown.map((r) => (
                    <tr key={r.id} className="border-t border-mist">
                      <td className="p-3 font-semibold"><Link href={`/admin/orders/${r.id}`}>{r.number}</Link></td>
                      <td className="p-3">{r.customer_name}</td>
                      <td className="p-3">{area(r)}</td>
                      <td className="p-3">{r.payment_method === "cod" ? "On delivery" : "Paystack"} · {r.payment_status.replace(/_/g, " ")}</td>
                      <td className="p-3"><StatusBadge status={r.status} /></td>
                      <td className="p-3 text-right">{formatNaira(r.total_kobo)}</td>
                      <td className="p-3 text-sm">{formatWhen(r.created_at)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </>
          )}
          <Pager page={page} hasMore={rows.length > PAGE_SIZE} makeHref={makeHref} />
        </>
      )}
    </div>
  );
}
