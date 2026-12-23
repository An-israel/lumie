import type { Metadata } from "next";
import { PolicyPage } from "@/components/site/policy-page";

export const metadata: Metadata = {
  title: "Returns",
  description: "Fan arrived faulty or damaged? WhatsApp us within 7 days with a photo of the item and box and we swap it. No change-of-mind returns; no warranty beyond the swap.",
  alternates: { canonical: "/returns" },
};

export default function Page() {
  return <PolicyPage slug="returns" />;
}
