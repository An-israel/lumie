import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { WhatsAppLink } from "@/components/site/whatsapp-button";
import { getPublicSettings } from "@/lib/data/catalog";
import { formatNaira } from "@/lib/money";
import { getOrderForCustomer } from "@/lib/orders/customer";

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

  const areaLabel = order.areaName ? `${order.areaName} (${order.zoneName})` : order.areaUnlisted;
  const whatsappMessage = `Hi Lumie, about my order ${order.number}.`;

  return (
    <div>
      <p className="text-center text-5xl" aria-hidden="true">✓</p>
      <h1 className="mt-2 text-center text-3xl font-extrabold">Thank you!</h1>
      <p className="mt-2 text-center text-lg">We&apos;ll confirm your order on WhatsApp before dispatch.</p>
      <p className="mt-4 text-center">
        Order number: <strong className="text-xl">{order.number}</strong>
      </p>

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
          Payment: {order.paymentMethod === "cod" ? "pay on delivery (cash or transfer to the rider)" : "online with Paystack"}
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
