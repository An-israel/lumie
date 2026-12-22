import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { ActionForm } from "@/components/admin/action-form";
import { Card, dangerButton, Field, inputClass, smallButton, StatusBadge, STATUS_LABEL, formatWhen } from "@/components/admin/ui";
import { requireStaff } from "@/lib/admin/session";
import { formatNaira, koboToNaira } from "@/lib/money";
import { ORDER_TRANSITIONS, type OrderStatus } from "@/lib/orders/status";
import { confirmationMessage } from "@/lib/orders/whatsapp-confirm";
import { formatNigerianPhone, toWhatsAppDigits } from "@/lib/phone";
import { supabaseServer } from "@/lib/supabase/server";
import { assignRider, recordCod, recordRefund, setUnlistedFee, transitionOrder } from "../actions";

export const metadata: Metadata = { title: "Order" };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// Which forward step each status offers as its main button.
const NEXT_STEP: Partial<Record<OrderStatus, { to: OrderStatus; label: string }>> = {
  pending_confirmation: { to: "confirmed", label: "Mark confirmed" },
  confirmed: { to: "dispatched", label: "Mark dispatched" },
  dispatched: { to: "delivered", label: "Mark delivered" },
};

async function OrderDetail({ params }: { params: PageProps<"/admin/orders/[id]">["params"] }) {
  const session = await requireStaff();
  const { id } = await params;
  if (!UUID.test(id)) notFound();
  const supabase = await supabaseServer();
  const [{ data: order }, { data: items }, { data: events }, { data: payments }, { data: refunds }, { data: cod }, { data: flags }] = await Promise.all([
    supabase.from("orders").select("*, delivery_areas(name, delivery_zones(name))").eq("id", id).maybeSingle(),
    supabase.from("order_items").select("name_snapshot, unit_price_kobo, quantity").eq("order_id", id),
    supabase.from("order_events").select("id, type, from_status, to_status, note, actor_id, created_at").eq("order_id", id).order("created_at"),
    supabase.from("payments").select("reference, amount_kobo, status, channel, paid_at, created_at").eq("order_id", id).order("created_at"),
    supabase.from("refunds").select("amount_kobo, reason, paystack_refund_reference, created_at").eq("order_id", id).order("created_at"),
    supabase.from("cod_collections").select("amount_kobo, method, collected_at").eq("order_id", id),
    supabase.from("reconciliation_flags").select("id, kind, details, resolved_at").eq("order_id", id),
  ]);
  if (!order) notFound();

  const status = order.status as OrderStatus;
  const area = order.delivery_areas as { name: string; delivery_zones: { name: string } | null } | null;
  const areaLabel = area?.name ?? (order.area_unlisted_text as string);
  const isOwner = session.role === "owner";
  const message = confirmationMessage({
    customerName: order.customer_name, number: order.number,
    items: (items ?? []).map((i) => ({ name: i.name_snapshot, quantity: i.quantity })),
    areaLabel, deliveryFeeKobo: order.delivery_fee_kobo, totalKobo: order.total_kobo,
    paymentMethod: order.payment_method, paid: order.payment_status === "paid",
  });
  const waHref = `https://wa.me/${toWhatsAppDigits(order.whatsapp)}?text=${encodeURIComponent(message)}`;
  const next = NEXT_STEP[status];
  const canCancel = ORDER_TRANSITIONS[status].some((s) => s.startsWith("cancelled"));
  const canNoResponse = ORDER_TRANSITIONS[status].includes("cancelled_no_response");
  const paidKobo = (payments ?? []).filter((p) => p.status === "success").reduce((s, p) => s + p.amount_kobo, 0) + (cod ?? []).reduce((s, c) => s + c.amount_kobo, 0);
  const refundedKobo = (refunds ?? []).reduce((s, r) => s + r.amount_kobo, 0);
  const hidden = (
    <>
      <input type="hidden" name="order_id" value={order.id} />
      <input type="hidden" name="version" value={order.version} />
    </>
  );

  return (
    <div className="space-y-4">
      <p><Link href="/admin/orders">← Orders</Link></p>
      <div className="flex flex-wrap items-center gap-3">
        <h1 className="text-2xl font-extrabold">{order.number}</h1>
        <StatusBadge status={status} />
        <span className="text-muted">{order.payment_method === "cod" ? "Pay on delivery" : "Paystack"} · {order.payment_status.replace(/_/g, " ")}</span>
      </div>

      <div className="grid grid-cols-[minmax(0,1fr)] gap-4 lg:grid-cols-[minmax(0,1fr)_22rem]">
        <div className="space-y-4">
          <Card title="Customer and delivery">
            <dl className="grid gap-x-4 gap-y-1 sm:grid-cols-[9rem_1fr]">
              <dt className="text-muted">Name</dt><dd>{order.customer_name}</dd>
              <dt className="text-muted">Phone</dt><dd><a href={`tel:${order.phone}`}>{formatNigerianPhone(order.phone)}</a></dd>
              <dt className="text-muted">WhatsApp</dt><dd>{formatNigerianPhone(order.whatsapp)}</dd>
              {order.email && (<><dt className="text-muted">Email</dt><dd>{order.email}</dd></>)}
              <dt className="text-muted">Area</dt><dd>{areaLabel}{area?.delivery_zones ? ` (${area.delivery_zones.name})` : " — not on our list"}</dd>
              <dt className="text-muted">Address</dt><dd>{order.address}</dd>
              {order.landmark && (<><dt className="text-muted">Landmark</dt><dd>{order.landmark}</dd></>)}
              {order.note && (<><dt className="text-muted">Note</dt><dd>{order.note}</dd></>)}
              {order.rider_name && (<><dt className="text-muted">Rider</dt><dd>{order.rider_name} {order.rider_phone ? formatNigerianPhone(order.rider_phone) : ""}</dd></>)}
              {order.cancel_reason && (<><dt className="text-muted">Cancelled</dt><dd>{order.cancel_reason}</dd></>)}
              <dt className="text-muted">Placed</dt><dd>{formatWhen(order.created_at)}</dd>
            </dl>
          </Card>

          <Card title="Items">
            <table className="order-items w-full text-left">
              <tbody>
                {(items ?? []).map((i, n) => (
                  <tr key={n} className="border-b border-mist">
                    <td className="py-2">{i.quantity} × {i.name_snapshot}</td>
                    <td className="py-2 text-right">{formatNaira(i.unit_price_kobo * i.quantity)}</td>
                  </tr>
                ))}
                <tr><td className="py-1 text-muted">Subtotal</td><td className="py-1 text-right">{formatNaira(order.subtotal_kobo)}</td></tr>
                <tr><td className="py-1 text-muted">Delivery</td><td className="py-1 text-right">{order.delivery_fee_kobo == null ? "To confirm" : formatNaira(order.delivery_fee_kobo)}</td></tr>
                <tr className="font-bold"><td className="py-1">Total</td><td className="py-1 text-right">{formatNaira(order.total_kobo)}</td></tr>
              </tbody>
            </table>
          </Card>

          <Card title="Payment record">
            {(payments ?? []).length === 0 && (cod ?? []).length === 0 && <p className="text-muted">No payments yet.</p>}
            <ul className="space-y-1">
              {(payments ?? []).map((p) => (
                <li key={p.reference}>Paystack {p.reference}: {formatNaira(p.amount_kobo)} · <strong>{p.status}</strong>{p.channel ? ` · ${p.channel}` : ""} · {formatWhen(p.paid_at ?? p.created_at)}</li>
              ))}
              {(cod ?? []).map((c, n) => (
                <li key={n}>Collected on delivery ({c.method}): {formatNaira(c.amount_kobo)} · {formatWhen(c.collected_at)}</li>
              ))}
              {(refunds ?? []).map((r, n) => (
                <li key={`r${n}`}>Refund {formatNaira(r.amount_kobo)}: {r.reason}{r.paystack_refund_reference ? ` (${r.paystack_refund_reference})` : ""} · {formatWhen(r.created_at)}</li>
              ))}
              {(flags ?? []).map((f) => (
                <li key={f.id} className="font-semibold">⚠ {f.kind.replace(/_/g, " ")} {f.resolved_at ? "(resolved)" : "(open)"}</li>
              ))}
            </ul>
          </Card>

          <Card title="Timeline">
            <ol className="space-y-2">
              {(events ?? []).map((e) => (
                <li key={e.id} className="border-l-4 border-breeze pl-3">
                  <span className="font-semibold">
                    {e.type === "status_changed" && e.to_status ? `${STATUS_LABEL[e.from_status ?? ""] ?? "New"} → ${STATUS_LABEL[e.to_status]}` : e.type.replace(/_/g, " ")}
                  </span>
                  {e.note ? ` — ${e.note}` : ""}
                  <span className="block text-sm text-muted">{formatWhen(e.created_at)}{e.actor_id ? (e.actor_id === session.userId ? " · you" : " · staff") : " · system"}</span>
                </li>
              ))}
            </ol>
          </Card>
        </div>

        <div className="space-y-4">
          {status === "pending_fee" && (
            <Card title="Set delivery fee">
              {isOwner ? (
                <ActionForm action={setUnlistedFee} submitLabel="Save fee" confirm="Set this delivery fee? The customer's total will change.">
                  {hidden}
                  <p className="text-sm">Area typed by the customer: <strong>{order.area_unlisted_text}</strong>. Agree the fee with the customer first.</p>
                  <Field label="Fee (₦)" name="fee" inputMode="decimal" required />
                </ActionForm>
              ) : (
                <p>The owner sets fees for areas not on the list.</p>
              )}
            </Card>
          )}

          {(status === "pending_confirmation" || status === "pending_fee") && (
            <Card title="Confirm with the customer">
              <a href={waHref} target="_blank" rel="noopener noreferrer" className="flex min-h-tap items-center justify-center rounded-full bg-action font-bold text-action-ink no-underline">
                Confirm on WhatsApp
              </a>
              <p className="mt-2 text-sm text-muted">Opens WhatsApp with this message:</p>
              <p className="mt-1 rounded-lg bg-mist p-2 text-sm" data-testid="wa-message">{message}</p>
            </Card>
          )}

          {next && (
            <Card title="Next step">
              <ActionForm action={transitionOrder} submitLabel={next.label}>
                {hidden}
                <input type="hidden" name="to" value={next.to} />
              </ActionForm>
            </Card>
          )}

          {(status === "confirmed" || status === "dispatched") && (
            <Card title="Rider">
              <ActionForm action={assignRider} submitLabel="Save rider" submitClassName={smallButton}>
                {hidden}
                <Field label="Name" name="rider_name" defaultValue={order.rider_name} />
                <Field label="Phone" name="rider_phone" type="tel" defaultValue={order.rider_phone} />
              </ActionForm>
            </Card>
          )}

          {status === "delivered" && order.payment_method === "cod" && order.payment_status === "cod_pending" && (
            <Card title="Record cash collected">
              <ActionForm action={recordCod} submitLabel="Record collection">
                {hidden}
                <Field label="Amount (₦)" name="amount" inputMode="decimal" defaultValue={koboToNaira(order.total_kobo)} required />
                <fieldset>
                  <legend className="font-semibold">Paid by</legend>
                  <label className="mr-4 inline-flex min-h-tap items-center gap-2"><input type="radio" name="method" value="cash" defaultChecked /> Cash</label>
                  <label className="inline-flex min-h-tap items-center gap-2"><input type="radio" name="method" value="transfer" /> Transfer</label>
                </fieldset>
              </ActionForm>
            </Card>
          )}

          {canCancel && (
            <Card title="Cancel order">
              <ActionForm action={transitionOrder} submitLabel="Cancel order" submitClassName={dangerButton} confirm="Cancel this order? Stock is released and the customer is emailed.">
                {hidden}
                {canNoResponse ? (
                  <fieldset>
                    <legend className="font-semibold">Why</legend>
                    <label className="flex min-h-tap items-center gap-2"><input type="radio" name="to" value="cancelled" defaultChecked /> Cancelled</label>
                    <label className="flex min-h-tap items-center gap-2"><input type="radio" name="to" value="cancelled_no_response" /> No response from customer</label>
                  </fieldset>
                ) : (
                  <input type="hidden" name="to" value="cancelled" />
                )}
                <label htmlFor="cancel-note" className="font-semibold">Reason (required)</label>
                <textarea id="cancel-note" name="note" required maxLength={500} className={`${inputClass} py-2`} rows={2} />
              </ActionForm>
            </Card>
          )}

          {isOwner && paidKobo > refundedKobo && (
            <Card title="Record a refund">
              <ActionForm action={recordRefund} submitLabel="Record refund" submitClassName={smallButton} confirm="Record this refund? Send the money back in the Paystack dashboard (or by transfer) — this only records it.">
                <input type="hidden" name="order_id" value={order.id} />
                <p className="text-sm text-muted">Refund the money in your Paystack dashboard or by transfer, then record it here. Up to {formatNaira(paidKobo - refundedKobo)}.</p>
                <Field label="Amount (₦)" name="amount" inputMode="decimal" required />
                <Field label="Reason" name="reason" required />
                <Field label="Paystack refund reference (optional)" name="reference" />
              </ActionForm>
            </Card>
          )}
        </div>
      </div>
    </div>
  );
}

export default function OrderPage({ params }: PageProps<"/admin/orders/[id]">) {
  return (
    <Suspense fallback={<p className="text-muted">Loading order…</p>}>
      <OrderDetail params={params} />
    </Suspense>
  );
}
