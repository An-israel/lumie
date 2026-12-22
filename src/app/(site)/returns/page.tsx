import type { Metadata } from "next";
import { PolicyPage } from "@/components/site/policy-page";

export const metadata: Metadata = {
  title: "Returns",
  description: "How to return a Lumie fan and what to do if it arrives damaged.",
  alternates: { canonical: "/returns" },
};

export default function Page() {
  return <PolicyPage slug="returns" />;
}
