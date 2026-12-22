import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { PayAgainButton } from "@/components/checkout/pay-again-button";
import { ReorderButton } from "@/components/checkout/reorder-button";
import { PaymentStatusRefresher } from "@/components/checkout/payment-status-refresher";
import { TrackOnView } from "@/components/pixels/track-on-view";
import { WhatsAppLink } from "@/components/site/whatsapp-button";
import { getPublicSettings } from "@/lib/data/catalog";
import { formatNaira } from "@/lib/money";
import { getOrderForCustomer, type CustomerOrder } from "@/lib/orders/customer";
import { peekPaymentStatus } from "@/lib/payments/service";
import { purchaseEventId } from "@/lib/pixels/shared";

const lagosTime = new Intl.DateTimeFormat("en-NG", { timeStyle: "short", timeZone: "Africa/Lagos" });

type PaymentView = "cod" | "paid" | "confirming" | "failed" | "unpaid" | "expired";

/**
 * What to tell a Paystack customer. "Paid" comes only from our database,
 * which only the verified webhook (or reconciliation) updates. When the
 * customer has just come back from Paystack, we ask Paystack (read-only) so
 * we can say "confirming" or "didn't go through" instead of guessing.
 */
async function paymentView(order: CustomerOrder, reference: string | undefined, returned: boolean): Promise<PaymentView> {
  if (order.paymentMethod === "cod") return "cod";
  if (order.paymentStatus === "paid") return "paid";
  if (order.status !== "awaiting_payment") return "expired";
  if (!returned || !reference?.startsWith(`${order.number}-`)) return "unpaid";
  const status = await peekPaymentStatus(reference);
  return status === "failed" ? "failed" : "confirming";
}

export const metadata: Metadata = { title: "Thank you", robots: { index: false } };

export default function ThanksPage({ params, searchParams }: PageProps<"/order/[number]/thanks">) {
  return (
    <div className="mx-auto max-w-xl px-4 py-10">
      <Suspense fallback={<p className="text-center text-muted">Loading your order…</p>}>
        <OrderThanks params={params} searchParams={searchParams} />
      </Suspense>
    </div>
  );
}

async function OrderThanks({ params, searchParams }: Pick<PageProps<"/order/[number]/thanks">, "params" | "searchParams">) {
  const [{ number }, query, settings] = await Promise.all([params, searchParams, getPublicSettings()]);
  const key = typeof query.key === "string" ? query.key : undefined;
  const reference = typeof query.reference === "string" ? query.reference : undefined;
  const order = await getOrderForCustomer(number, key);

  if (!order) {
    return (
      <div className="text-center">
        <h1 className="text-2xl font-extrabold">We couldn&apos;t show this order</h1>
        <p className="mt-2 text-muted">Use the link from your order confirmation, or track it with your order number and phone.</p>
        <Link href="/track" className="mt-6 inline-block font-semibold">Track my order</Link>
      </div>
    );
  }

  const payment = await paymentView(order, reference, query.returned === "1");
  const areaLabel = order.areaName ? `${order.areaName} (${order.zoneName})` : order.areaUnlisted;
  const whatsappMessage = `Hi Lumie, about my order ${order.number}.`;
  // Purchase for the ads: paid online, or pay on delivery when the owner chose
  // "when placed". Same event id as the server-side copy, so it counts once.
  const isPurchase = payment === "paid" || (payment === "cod" && settings.codPurchaseEvent === "created");

  return (
    <div>
      {isPurchase && (
        <TrackOnView
          event="Purchase"
          items={order.items.map((item) => ({ id: item.productId, name: item.name, quantity: item.quantity, priceKobo: item.unitPriceKobo }))}
          valueKobo={order.totalKobo}
          eventId={purchaseEventId(order.number)}
          onceKey={`lumie_purchase_${order.number}`}
        />
      )}
      {payment === "cod" || payment === "paid" || payment === "confirming" ? (
        <>
          <p className="text-center text-5xl" aria-hidden="true">✓</p>
          <h1 className="mt-2 text-center text-3xl font-extrabold">Thank you!</h1>
          <p className="mt-2 text-center text-lg">We&apos;ll confirm your order on WhatsApp before dispatch.</p>
        </>
      ) : payment === "expired" ? (
        <h1 className="text-center text-3xl font-extrabold">Payment not completed</h1>
      ) : (
        <h1 className="text-center text-3xl font-extrabold">Almost done: complete your payment</h1>
      )}
      <p className="mt-4 text-center">
        Order number: <strong className="text-xl">{order.number}</strong>
      </p>

      {payment !== "cod" && (
        <section aria-labelledby="payment-status" aria-live="polite" className="mt-6 rounded-2xl border-2 border-mist p-5">
          <h2 id="payment-status" className="text-lg font-bold">Payment</h2>
          {payment === "paid" && <p className="mt-1 font-semibold text-[#067647]">Payment received. Thank you!</p>}
          {payment === "confirming" && (
            <>
              <p className="mt-1 font-semibold">Confirming your payment with Paystack…</p>
              <p className="text-sm text-muted">This usually takes a few seconds. You don&apos;t need to pay again.</p>
              <PaymentStatusRefresher />
            </>
          )}
          {(payment === "failed" || payment === "unpaid") && (
            <div className="mt-1 space-y-3">
              <p className="font-semibold">
                {payment === "failed" ? "Your payment didn't go through. No money was taken." : "We haven't received your payment yet."}
              </p>
              {order.expiresAt && (
                <p className="text-sm text-muted">
                  We&apos;re holding your order until {lagosTime.format(new Date(order.expiresAt))} (Lagos time).
                </p>
              )}
              <PayAgainButton number={order.number} orderKey={key!} label={payment === "failed" ? "Try payment again" : "Pay now"} />
            </div>
          )}
          {payment === "expired" && order.paymentReceived && (
            <p className="mt-1">
              We received your payment after this order had expired. We&apos;ll contact you on WhatsApp to deliver it or refund you in full.
            </p>
          )}
          {payment === "expired" && !order.paymentReceived && (
            <p className="mt-1">
              This order expired before payment, so it was cancelled and nothing was charged. Place a new order, or chat with us on WhatsApp.
            </p>
          )}
          {payment === "expired" && !order.paymentReceived && order.status === "cancelled" && (
            <div className="mt-3">
              <ReorderButton items={order.items.map((item) => ({ productId: item.productId, quantity: item.quantity }))} />
            </div>
          )}
        </section>
      )}

      <section aria-labelledby="order-summary" className="mt-8 rounded-2xl bg-mist p-5">
        <h2 id="order-summary" className="text-lg font-bold">Your order</h2>
        <ul className="mt-3 space-y-1">
          {order.items.map((item) => (
            <li key={item.name} className="flex justify-between gap-3">
              <span>{item.quantity} × {item.name}</span>
              <span className="font-semibold">{formatNaira(item.unitPriceKobo * item.quantity)}</span>
            </li>
          ))}
        </ul>
        <div className="mt-3 flex justify-between gap-3 border-t border-white pt-2">
          <span>Delivery to {areaLabel}</span>
          <span className="font-semibold">
            {order.deliveryFeeKobo != null ? formatNaira(order.deliveryFeeKobo) : "To confirm on WhatsApp"}
          </span>
        </div>
        <div className="mt-2 flex justify-between gap-3 border-t border-white pt-2 text-lg">
          <span className="font-semibold">Total</span>
          <span className="font-extrabold">{formatNaira(order.totalKobo)}</span>
        </div>
        {order.deliveryFeeKobo == null && (
          <p className="mt-1 text-sm text-muted">Plus the delivery fee we agree with you on WhatsApp.</p>
        )}
        <p className="mt-3 text-sm">
          Estimated delivery:{" "}
          {order.deliveryTimeText ?? (
            <mark className="rounded bg-glow px-1 font-semibold text-night">[my delivery times per zone]</mark>
          )}
        </p>
        <p className="mt-1 text-sm">
          Payment:{" "}
          {order.paymentMethod === "cod"
            ? "pay on delivery (cash or transfer to the rider)"
            : order.paymentStatus === "paid"
              ? "paid online with Paystack"
              : "online with Paystack (not paid yet)"}
        </p>
      </section>

      <WhatsAppLink
        number={settings.whatsappNumber}
        message={whatsappMessage}
        className="mt-6 inline-flex min-h-tap w-full items-center justify-center rounded-full bg-[#25D366] px-6 font-bold text-night no-underline"
      >
        Chat with us on WhatsApp
      </WhatsAppLink>
      <p className="mt-4 text-center text-sm text-muted">
        Keep your order number. You can <Link href="/track">track your order</Link> with it and your phone number.
      </p>
    </div>
  );
}
