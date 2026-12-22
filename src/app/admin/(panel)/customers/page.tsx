import type { Metadata } from "next";
import Link from "next/link";
import { inputClass, PageTitle, Pager, smallButton, formatWhen } from "@/components/admin/ui";
import { requireStaff } from "@/lib/admin/session";
import { formatNaira } from "@/lib/money";
import { formatNigerianPhone, toWhatsAppDigits } from "@/lib/phone";
import { supabaseServer } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "Customers" };
const PAGE_SIZE = 30;
const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) ?? "";

export default async function CustomersPage({ searchParams }: PageProps<"/admin/customers">) {
  await requireStaff();
  const q = await searchParams;
  const search = one(q.q).replace(/[,()%]/g, "").slice(0, 60);
  const page = Math.max(1, Number(one(q.page)) || 1);
  const supabase = await supabaseServer();
  let query = supabase.from("admin_customers").select("*");
  if (search) query = query.or(`name.ilike.%${search}%,phone.ilike.%${search.replace(/^0/, "")}%,email.ilike.%${search}%`);
  const { data } = await query.order("last_order_at", { ascending: false }).range((page - 1) * PAGE_SIZE, page * PAGE_SIZE);
  const rows = data ?? [];
  return (
    <div>
      <PageTitle>Customers</PageTitle>
      <p className="mb-3 text-muted">Built from orders, grouped by phone number. There are no customer accounts.</p>
      <form role="search" className="mb-4 flex flex-wrap items-end gap-3">
        <label className="font-semibold">Search<input name="q" defaultValue={search} placeholder="Name, phone or email" className={inputClass} /></label>
        <button type="submit" className={smallButton}>Search</button>
      </form>
      {rows.length === 0 ? <p className="rounded-2xl bg-white p-4">No customers yet.</p> : (
        <ul className="grid gap-3 md:grid-cols-2">
          {rows.slice(0, PAGE_SIZE).map((c) => (
            <li key={c.phone} className="rounded-2xl bg-white p-4">
              <p className="font-bold">{c.name}</p>
              <p>
                <a href={`tel:${c.phone}`}>{formatNigerianPhone(c.phone)}</a> ·{" "}
                <a href={`https://wa.me/${toWhatsAppDigits(c.phone)}`} target="_blank" rel="noopener noreferrer">WhatsApp</a>
                {c.email ? <> · {c.email}</> : null}
              </p>
              <p className="text-sm text-muted">
                {c.order_count} order{c.order_count === 1 ? "" : "s"} · {c.delivered_count} delivered · {formatNaira(c.paid_kobo)} paid · last {formatWhen(c.last_order_at)}
              </p>
              <Link href={`/admin/orders?q=${encodeURIComponent(c.phone.replace("+234", ""))}`} className="text-sm">See orders</Link>
            </li>
          ))}
        </ul>
      )}
      <Pager page={page} hasMore={rows.length > PAGE_SIZE} makeHref={(n) => `/admin/customers?${new URLSearchParams({ ...(search ? { q: search } : {}), page: String(n) })}`} />
    </div>
  );
}
