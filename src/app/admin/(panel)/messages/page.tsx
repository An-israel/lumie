import type { Metadata } from "next";
import Link from "next/link";
import { ActionForm } from "@/components/admin/action-form";
import { PageTitle, Pager, smallButton, formatWhen } from "@/components/admin/ui";
import { requireStaff } from "@/lib/admin/session";
import { formatNigerianPhone, toWhatsAppDigits } from "@/lib/phone";
import { supabaseServer } from "@/lib/supabase/server";
import { markHandled } from "./actions";

export const metadata: Metadata = { title: "Messages" };
const PAGE_SIZE = 20;
const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) ?? "";

export default async function MessagesPage({ searchParams }: PageProps<"/admin/messages">) {
  await requireStaff();
  const q = await searchParams;
  const showHandled = one(q.show) === "handled";
  const page = Math.max(1, Number(one(q.page)) || 1);
  const supabase = await supabaseServer();
  let query = supabase.from("contact_messages").select("*");
  query = showHandled ? query.not("handled_at", "is", null) : query.is("handled_at", null);
  const { data } = await query.order("created_at", { ascending: false }).range((page - 1) * PAGE_SIZE, page * PAGE_SIZE);
  const rows = data ?? [];
  return (
    <div>
      <PageTitle actions={<Link href={showHandled ? "/admin/messages" : "/admin/messages?show=handled"}>{showHandled ? "Inbox" : "Handled"}</Link>}>
        {showHandled ? "Handled messages" : "Messages"}
      </PageTitle>
      {rows.length === 0 ? <p className="rounded-2xl bg-white p-4">{showHandled ? "Nothing here." : "Inbox empty."}</p> : (
        <ul className="space-y-3">
          {rows.slice(0, PAGE_SIZE).map((m) => (
            <li key={m.id} className="rounded-2xl bg-white p-4">
              <p className="font-bold">{m.name} <span className="text-sm font-normal text-muted">· {formatWhen(m.created_at)}</span></p>
              <p className="text-sm">
                {m.phone && <><a href={`tel:${m.phone}`}>{formatNigerianPhone(m.phone)}</a> · <a href={`https://wa.me/${toWhatsAppDigits(m.phone)}`} target="_blank" rel="noopener noreferrer">WhatsApp</a></>}
                {m.phone && m.email ? " · " : ""}
                {m.email && <a href={`mailto:${m.email}`}>{m.email}</a>}
              </p>
              <p className="mt-2 whitespace-pre-wrap">{m.message}</p>
              <ActionForm action={markHandled} submitLabel={showHandled ? "Back to inbox" : "Mark handled"} submitClassName={`${smallButton} mt-3`}>
                <input type="hidden" name="id" value={m.id} />
                <input type="hidden" name="handled" value={String(!showHandled)} />
              </ActionForm>
            </li>
          ))}
        </ul>
      )}
      <Pager page={page} hasMore={rows.length > PAGE_SIZE} makeHref={(n) => `/admin/messages?${new URLSearchParams({ ...(showHandled ? { show: "handled" } : {}), page: String(n) })}`} />
    </div>
  );
}
