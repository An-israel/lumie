import { NextResponse, type NextRequest } from "next/server";
import { toCsv } from "@/lib/admin/csv";
import { getAdminState } from "@/lib/admin/session";
import { supabaseServer } from "@/lib/supabase/server";

// CSV of Paystack payments and cash collections (staff; RLS applies).
export async function GET(request: NextRequest) {
  const state = await getAdminState();
  if (state.state !== "ok") return new NextResponse("Sign in first.", { status: 401 });
  const status = request.nextUrl.searchParams.get("status") ?? "";
  const supabase = await supabaseServer();
  let query = supabase.from("payments").select("reference, amount_kobo, status, channel, paid_at, created_at, orders(number, customer_name)");
  if (["initialized", "success", "failed", "abandoned"].includes(status)) query = query.eq("status", status);
  const [{ data: payments, error }, { data: cod }] = await Promise.all([
    query.order("created_at", { ascending: false }).limit(10_000),
    status && status !== "success" ? Promise.resolve({ data: [] }) : supabase.from("cod_collections").select("amount_kobo, method, collected_at, orders(number, customer_name)").order("collected_at", { ascending: false }).limit(10_000),
  ]);
  if (error) return new NextResponse("Couldn't export.", { status: 500 });
  type O = { number?: string; customer_name?: string } | null;
  const rows: unknown[][] = [
    ...(payments ?? []).map((p) => ["paystack", p.reference, (p.orders as O)?.number, (p.orders as O)?.customer_name, p.status, p.channel, (p.amount_kobo / 100).toFixed(2), p.paid_at ?? "", p.created_at]),
    ...((cod ?? []) as { amount_kobo: number; method: string; collected_at: string; orders: unknown }[]).map((c) => ["on_delivery", "", (c.orders as O)?.number, (c.orders as O)?.customer_name, `collected_${c.method}`, c.method, (c.amount_kobo / 100).toFixed(2), c.collected_at, c.collected_at]),
  ];
  const csv = toCsv(["source", "reference", "order", "customer", "status", "channel", "amount_naira", "paid_at", "created_at"], rows);
  const date = new Date().toISOString().slice(0, 10);
  return new NextResponse(csv, {
    headers: { "content-type": "text/csv; charset=utf-8", "content-disposition": `attachment; filename="lumie-payments-${date}.csv"`, "cache-control": "private, no-store" },
  });
}
