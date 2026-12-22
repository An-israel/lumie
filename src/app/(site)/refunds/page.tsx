import type { Metadata } from "next";
import { PolicyPage } from "@/components/site/policy-page";

export const metadata: Metadata = {
  title: "Refunds",
  description: "How Lumie refunds prepaid and pay-on-delivery orders.",
  alternates: { canonical: "/refunds" },
};

export default function Page() {
  return <PolicyPage slug="refunds" />;
}
