import type { Metadata } from "next";
import { PolicyPage } from "@/components/site/policy-page";

export const metadata: Metadata = {
  title: "Delivery in Lagos: areas, fees and times",
  description: "Delivery fees and times for every Lagos area. The fee for your area is added at checkout.",
  alternates: { canonical: "/delivery" },
};

export default function Page() {
  return <PolicyPage slug="delivery" />;
}
