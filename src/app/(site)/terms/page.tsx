import type { Metadata } from "next";
import { PolicyPage } from "@/components/site/policy-page";

export const metadata: Metadata = {
  title: "Terms of sale",
  description: "The terms that apply when you buy from Lumie.",
  alternates: { canonical: "/terms" },
};

export default function Page() {
  return <PolicyPage slug="terms" />;
}
