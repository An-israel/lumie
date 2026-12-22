import type { Metadata } from "next";
import { PolicyPage } from "@/components/site/policy-page";

export const metadata: Metadata = {
  title: "Privacy policy",
  description: "What personal data Lumie collects, why, and your rights under the Nigeria Data Protection Act 2023.",
  alternates: { canonical: "/privacy" },
};

export default function Page() {
  return <PolicyPage slug="privacy" />;
}
