import { Link, Text } from "@react-email/components";
import type { ReactElement } from "react";
import { formatNaira } from "@/lib/money";
import { colours, Layout, OrderSummary, PrimaryLink, small, text } from "./layout";
import type { Brand, EmailOrder } from "./types";

export type RenderedTemplate = { subject: string; element: ReactElement };

const CONFIRM_LINE = "We'll confirm your order on WhatsApp before dispatch.";
const about = (order: EmailOrder) => `Hi, about my order ${order.number}.`;
const firstName = (name: string) => name.trim().split(/\s+/)[0] ?? name;
const link = { color: colours.breezeStrong };

// ---------- Customer emails ----------

export function orderReceived(brand: Brand, order: EmailOrder): RenderedTemplate {
  return {
    subject: `Order ${order.number} received`,
    element: (
      <Layout brand={brand} preview={CONFIRM_LINE} heading={`Thank you, ${firstName(order.customerName)}!`} whatsappMessage={about(order)}>
        <Text style={{ ...text, fontWeight: 700 }}>{CONFIRM_LINE}</Text>
        <Text style={text}>We&apos;ve received your order. Here&apos;s what you ordered:</Text>
        <OrderSummary order={order} />
        <Text style={text}>
          Delivering to: {order.address}
          {order.landmark ? ` (near ${order.landmark})` : ""}, {order.areaLabel}
        </Text>
        <PrimaryLink href={order.orderUrl}>View your order</PrimaryLink>
      </Layout>
    ),
  };
}

export function paymentReceived(brand: Brand, order: EmailOrder): RenderedTemplate {
  return {
    subject: `Payment received for order ${order.number}`,
    element: (
      <Layout brand={brand} preview={`We've received ${formatNaira(order.totalKobo)}. ${CONFIRM_LINE}`} heading="Payment received. Thank you!" whatsappMessage={about(order)}>
        <Text style={text}>
          Paystack has confirmed your payment of <strong>{formatNaira(order.totalKobo)}</strong>.
        </Text>
        <Text style={{ ...text, fontWeight: 700 }}>{CONFIRM_LINE}</Text>
        <OrderSummary order={order} />
        <PrimaryLink href={order.orderUrl}>View your order</PrimaryLink>
      </Layout>
    ),
  };
}

export function orderConfirmed(brand: Brand, order: EmailOrder): RenderedTemplate {
  return {
    subject: `Order ${order.number} confirmed`,
    element: (
      <Layout brand={brand} preview="Your order is confirmed and being prepared." heading="Your order is confirmed" whatsappMessage={about(order)}>
        <Text style={text}>Thanks for confirming, {firstName(order.customerName)}. We&apos;re preparing your order for delivery.</Text>
        <OrderSummary order={order} />
        <PrimaryLink href={order.orderUrl}>View your order</PrimaryLink>
      </Layout>
    ),
  };
}

export function orderDispatched(brand: Brand, order: EmailOrder): RenderedTemplate {
  return {
    subject: `Order ${order.number} is on its way`,
    element: (
      <Layout brand={brand} preview="Your order has left us and is on its way." heading="Your order is on its way" whatsappMessage={about(order)}>
        <Text style={text}>Your order has been dispatched to {order.areaLabel}.</Text>
        {(order.riderName || order.riderPhone) && (
          <Text style={text}>
            Rider: <strong>{order.riderName ?? "our rider"}</strong>
            {order.riderPhone ? (
              <>
                {" "}
                (<Link href={`tel:${order.riderPhone}`} style={link}>{order.riderPhone}</Link>)
              </>
            ) : null}
          </Text>
        )}
        {order.paymentMethod === "cod" && (
          <Text style={text}>
            Please have <strong>{formatNaira(order.totalKobo)}</strong> ready, in cash or by transfer to the rider.
          </Text>
        )}
        <OrderSummary order={order} />
      </Layout>
    ),
  };
}

export function orderDelivered(brand: Brand, order: EmailOrder): RenderedTemplate {
  return {
    subject: `Order ${order.number} delivered. Thank you!`,
    element: (
      <Layout brand={brand} preview="Your order has been delivered. Enjoy the breeze!" heading="Delivered. Thank you!" whatsappMessage={about(order)}>
        <Text style={text}>Your order {order.number} has been delivered. Thank you for choosing {brand.businessName}.</Text>
        <Text style={text}>Any questions about your fan? Message us on WhatsApp and we&apos;ll help.</Text>
        <Text style={small}>
          <Link href={`${brand.siteUrl}/returns`} style={link}>Returns policy</Link>
        </Text>
      </Layout>
    ),
  };
}

export function orderCancelled(brand: Brand, order: EmailOrder): RenderedTemplate {
  const prepaid = order.paymentStatus === "paid" || order.paymentStatus === "refunded";
  return {
    subject: `Order ${order.number} cancelled`,
    element: (
      <Layout brand={brand} preview="Your order has been cancelled." heading="Your order was cancelled" whatsappMessage={about(order)}>
        <Text style={text}>Your order {order.number} has been cancelled.</Text>
        {order.cancelReason && <Text style={text}>Reason: {order.cancelReason}</Text>}
        {prepaid ? (
          <Text style={text}>
            You paid <strong>{formatNaira(order.totalKobo)}</strong> online, so we&apos;ll refund you. See our{" "}
            <Link href={`${brand.siteUrl}/refunds`} style={link}>refund policy</Link> for how and when.
          </Text>
        ) : (
          <Text style={text}>Nothing was charged.</Text>
        )}
        <Text style={text}>If this is a mistake, message us on WhatsApp.</Text>
      </Layout>
    ),
  };
}

export function paymentNotCompleted(brand: Brand, order: EmailOrder): RenderedTemplate {
  return {
    subject: `Payment not completed for order ${order.number}`,
    element: (
      <Layout brand={brand} preview="Your payment wasn't completed, so the order was released." heading="Payment not completed" whatsappMessage={about(order)}>
        <Text style={text}>
          We didn&apos;t receive payment for order {order.number} in time, so we released it. Nothing was charged.
        </Text>
        <Text style={text}>Still want it? You can order again in a minute.</Text>
        <PrimaryLink href={order.orderUrl}>Order again</PrimaryLink>
      </Layout>
    ),
  };
}

// ---------- Owner emails ----------

export function ownerNewOrder(brand: Brand, order: EmailOrder): RenderedTemplate {
  const payment =
    order.paymentMethod === "cod" ? "Pay on delivery" : order.paymentStatus === "paid" ? "Paid online (Paystack)" : "Paystack (unpaid)";
  return {
    subject: `New order ${order.number}: ${formatNaira(order.totalKobo)}, ${order.zoneName ?? "area to confirm"}, ${payment}`,
    element: (
      <Layout
        brand={brand}
        audience="owner"
        preview={`${order.customerName}, ${order.areaLabel}, ${payment}`}
        heading={`New order ${order.number}`}
        whatsappMessage={`Hi ${firstName(order.customerName)}, this is ${brand.businessName} about your order ${order.number}.`}
        whatsappTo={order.whatsapp}
      >
        <Text style={text}>
          <strong>{order.customerName}</strong>, {order.phone}
          {order.whatsapp !== order.phone ? ` (WhatsApp ${order.whatsapp})` : ""}
        </Text>
        <Text style={text}>
          Zone: <strong>{order.zoneName ?? "Unlisted area: set the fee"}</strong>. Payment: <strong>{payment}</strong>.
        </Text>
        <Text style={text}>
          {order.address}
          {order.landmark ? ` (near ${order.landmark})` : ""}, {order.areaLabel}
        </Text>
        {order.note && <Text style={text}>Note: {order.note}</Text>}
        <OrderSummary order={order} />
        <PrimaryLink href={order.adminUrl}>Open in admin</PrimaryLink>
      </Layout>
    ),
  };
}

export function ownerLowStock(brand: Brand, data: { productName: string; available: number; threshold: number; adminUrl: string }): RenderedTemplate {
  return {
    subject: `Low stock: ${data.productName} (${data.available} left)`,
    element: (
      <Layout brand={brand} audience="owner" preview={`${data.available} available`} heading="Low stock" whatsappMessage="Restock">
        <Text style={text}>
          <strong>{data.productName}</strong> has <strong>{data.available}</strong> available (your alert level is {data.threshold}).
        </Text>
        <PrimaryLink href={data.adminUrl}>Update stock</PrimaryLink>
      </Layout>
    ),
  };
}

export function ownerContactMessage(
  brand: Brand,
  data: { name: string; phone: string | null; email: string | null; message: string; adminUrl: string },
): RenderedTemplate {
  return {
    subject: `Contact form: ${data.name}`,
    element: (
      <Layout brand={brand} audience="owner" preview={data.message.slice(0, 90)} heading="New message from the contact form" whatsappMessage={`Hi ${firstName(data.name)}, thanks for your message to ${brand.businessName}.`} whatsappTo={data.phone}>
        <Text style={text}>
          <strong>{data.name}</strong>
          {data.phone ? `, ${data.phone}` : ""}
          {data.email ? `, ${data.email}` : ""}
        </Text>
        <Text style={{ ...text, whiteSpace: "pre-wrap", backgroundColor: colours.mist, padding: "12px", borderRadius: "8px" }}>{data.message}</Text>
        <PrimaryLink href={data.adminUrl}>Open messages</PrimaryLink>
      </Layout>
    ),
  };
}

const PROBLEM_TEXT: Record<string, string> = {
  paid_after_expiry: "A customer paid after their order had expired and its stock was released. Deliver it if stock allows, or refund them.",
  duplicate_payment: "A customer paid twice for the same order. Refund the extra payment.",
  amount_mismatch: "A payment arrived for a different amount than the order. It was not accepted; check it in Paystack.",
  unknown_reference: "Paystack reported a payment we can't match to an order. Check it in Paystack.",
};

export function ownerPaymentProblem(brand: Brand, data: { kind: string; reference: string; order: EmailOrder | null; adminUrl: string }): RenderedTemplate {
  return {
    subject: `Payment needs attention: ${data.order?.number ?? data.reference}`,
    element: (
      <Layout brand={brand} audience="owner" preview={PROBLEM_TEXT[data.kind] ?? data.kind} heading="Payment needs attention" whatsappMessage={data.order ? `Hi ${firstName(data.order.customerName)}, this is ${brand.businessName} about your payment for order ${data.order.number}.` : "Payment problem"} whatsappTo={data.order?.whatsapp}>
        <Text style={text}>{PROBLEM_TEXT[data.kind] ?? `Problem: ${data.kind}`}</Text>
        <Text style={text}>Paystack reference: {data.reference}</Text>
        {data.order && <OrderSummary order={data.order} />}
        <PrimaryLink href={data.adminUrl}>Open reconciliation</PrimaryLink>
      </Layout>
    ),
  };
}

export function ownerDailySummary(
  brand: Brand,
  data: { date: string; orders: number; revenueKobo: number; pendingConfirmation: number; pendingFee: number; adminUrl: string },
): RenderedTemplate {
  return {
    subject: `Daily summary ${data.date}: ${data.orders} orders, ${formatNaira(data.revenueKobo)}`,
    element: (
      <Layout brand={brand} audience="owner" preview={`${data.orders} orders yesterday`} heading={`Summary for ${data.date}`} whatsappMessage="Daily summary">
        <Text style={text}>Orders: <strong>{data.orders}</strong></Text>
        <Text style={text}>Revenue (paid online and cash collected): <strong>{formatNaira(data.revenueKobo)}</strong></Text>
        <Text style={text}>Waiting for WhatsApp confirmation: <strong>{data.pendingConfirmation}</strong></Text>
        <Text style={text}>Unlisted areas waiting for a fee: <strong>{data.pendingFee}</strong></Text>
        <PrimaryLink href={data.adminUrl}>Open the dashboard</PrimaryLink>
      </Layout>
    ),
  };
}

export function ownerSystemAlert(
  brand: Brand,
  data: { problems: { title: string; detail: string }[]; adminUrl: string },
): RenderedTemplate {
  return {
    subject: `Lumie needs attention: ${data.problems.map((p) => p.title).join(", ")}`,
    element: (
      <Layout brand={brand} audience="owner" preview={data.problems[0]?.title ?? "System alert"} heading="Something needs your attention" whatsappMessage="System alert">
        {data.problems.map((problem) => (
          <Text key={problem.title} style={text}>
            <strong>{problem.title}.</strong> {problem.detail}
          </Text>
        ))}
        <PrimaryLink href={data.adminUrl}>Open the system page</PrimaryLink>
        <Text style={small}>You get each kind of alert at most once a day. The runbook (docs/RUNBOOK.md) says what to do.</Text>
      </Layout>
    ),
  };
}
