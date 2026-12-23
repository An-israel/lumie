import { Body, Button, Container, Head, Heading, Hr, Html, Img, Link, Preview, Section, Text } from "@react-email/components";
import type { ReactNode } from "react";
import { formatNaira } from "@/lib/money";
import type { Brand, EmailOrder } from "./types";

// Lumie's brand colours (docs/DESIGN.md), inline for email clients.
export const colours = {
  night: "#0a1628",
  breezeStrong: "#0066ff",
  glow: "#fff47d",
  action: "#0066ff",
  mist: "#f6f8fb",
  ink: "#1a1f2b",
  muted: "#5b6472",
  white: "#ffffff",
};
const font = "-apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif";

export const text = { color: colours.ink, fontSize: "16px", lineHeight: "24px", margin: "0 0 12px" };
export const small = { color: colours.muted, fontSize: "14px", lineHeight: "20px", margin: "0 0 8px" };

export function whatsappHref(brand: Brand, message: string): string {
  if (!brand.whatsappNumber) return `${brand.siteUrl}/contact`;
  return `https://wa.me/${brand.whatsappNumber.replace(/\D/g, "")}?text=${encodeURIComponent(message)}`;
}

export function Layout({
  brand,
  preview,
  heading,
  children,
  whatsappMessage,
  audience = "customer",
  whatsappTo,
}: {
  brand: Brand;
  preview: string;
  heading: string;
  children: ReactNode;
  whatsappMessage: string;
  audience?: "customer" | "owner";
  /** Owner alerts about a customer: chat with that customer instead of the shop's own number. */
  whatsappTo?: string | null;
}) {
  const href = whatsappTo ? whatsappHref({ ...brand, whatsappNumber: whatsappTo }, whatsappMessage) : whatsappHref(brand, whatsappMessage);
  return (
    <Html lang="en">
      <Head />
      <Preview>{preview}</Preview>
      <Body style={{ backgroundColor: colours.mist, fontFamily: font, margin: 0, padding: "16px 0" }}>
        <Container style={{ backgroundColor: colours.white, borderRadius: "12px", maxWidth: "560px", margin: "0 auto", overflow: "hidden" }}>
          <Section style={{ backgroundColor: colours.night, padding: "16px 24px" }}>
            <Text style={{ color: colours.white, fontSize: "22px", fontWeight: 800, margin: 0, lineHeight: "28px" }}>
              {/* PNG, not SVG: Gmail and Outlook don't show SVG images. */}
              <Img src={`${brand.siteUrl}/brand/lumie-mark-yellow-56.png`} width="28" height="28" alt="" style={{ display: "inline-block", verticalAlign: "-6px", marginRight: "8px" }} />
              {brand.businessName}
              {audience === "owner" && <span style={{ color: colours.glow, fontSize: "14px", fontWeight: 700 }}>{"  "}Owner alert</span>}
            </Text>
          </Section>
          <Section style={{ padding: "24px" }}>
            <Heading as="h1" style={{ color: colours.night, fontSize: "24px", lineHeight: "30px", margin: "0 0 16px" }}>
              {heading}
            </Heading>
            {children}
            <Section style={{ marginTop: "24px" }}>
              <Button
                href={href}
                style={{ backgroundColor: colours.action, color: colours.white, borderRadius: "999px", fontSize: "16px", fontWeight: 700, padding: "14px 24px" }}
              >
                {whatsappTo ? "WhatsApp the customer" : audience === "owner" ? "Open WhatsApp" : "Chat with us on WhatsApp"}
              </Button>
            </Section>
          </Section>
          <Hr style={{ borderColor: colours.mist, margin: 0 }} />
          <Section style={{ padding: "16px 24px" }}>
            <Text style={small}>
              {brand.businessName}: rechargeable fans for Lagos power cuts.{" "}
              <Link href={brand.siteUrl} style={{ color: colours.breezeStrong }}>
                {brand.siteUrl.replace(/^https?:\/\//, "")}
              </Link>
            </Text>
            {audience === "customer" && (
              <Text style={small}>You&apos;re getting this email because you placed an order with us.</Text>
            )}
          </Section>
        </Container>
      </Body>
    </Html>
  );
}

export function PrimaryLink({ href, children }: { href: string; children: ReactNode }) {
  return (
    <Button
      href={href}
      style={{ backgroundColor: colours.night, color: colours.white, borderRadius: "999px", fontSize: "16px", fontWeight: 700, padding: "14px 24px", marginTop: "8px" }}
    >
      {children}
    </Button>
  );
}

const cell = { color: colours.ink, fontSize: "15px", padding: "4px 0" };
const right = { ...cell, textAlign: "right" as const, fontWeight: 700 };

/** Items, delivery and total, as calculated on the server for this order. */
export function OrderSummary({ order }: { order: EmailOrder }) {
  return (
    <Section style={{ backgroundColor: colours.mist, borderRadius: "12px", padding: "16px", margin: "8px 0 16px" }}>
      <Text style={{ ...text, fontWeight: 700 }}>Order {order.number}</Text>
      <table className="order-summary" width="100%" cellPadding={0} cellSpacing={0} role="presentation">
        <tbody>
          {order.items.map((item) => (
            <tr key={item.name}>
              <td style={cell}>
                {item.quantity} × {item.name}
              </td>
              <td style={right}>{formatNaira(item.lineTotalKobo)}</td>
            </tr>
          ))}
          <tr>
            <td style={cell}>Delivery to {order.areaLabel}</td>
            <td style={right}>{order.deliveryFeeKobo == null ? "To confirm on WhatsApp" : formatNaira(order.deliveryFeeKobo)}</td>
          </tr>
          <tr>
            <td style={{ ...cell, fontWeight: 700, fontSize: "17px", paddingTop: "8px" }}>Total</td>
            <td style={{ ...right, fontSize: "17px", paddingTop: "8px" }}>{formatNaira(order.totalKobo)}</td>
          </tr>
        </tbody>
      </table>
      {order.deliveryFeeKobo == null && <Text style={small}>Plus the delivery fee we agree with you on WhatsApp.</Text>}
      {order.deliveryTimeText && <Text style={small}>Estimated delivery: {order.deliveryTimeText}</Text>}
      <Text style={small}>
        Payment:{" "}
        {order.paymentMethod === "cod"
          ? "pay on delivery (cash or transfer to the rider)"
          : order.paymentStatus === "paid" || order.paymentStatus === "refunded"
            ? "paid online with Paystack"
            : "online with Paystack (not paid)"}
      </Text>
    </Section>
  );
}
