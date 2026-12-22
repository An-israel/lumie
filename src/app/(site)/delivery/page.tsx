import type { Metadata } from "next";
import { PolicyPage } from "@/components/site/policy-page";

export const metadata: Metadata = {
  title: "Delivery in Lagos: areas, fees and pay on delivery",
  description: "Delivery fees for every Lagos area, delivery times, pay on delivery in Lagos, and prepaid delivery to Ogun and Ibadan.",
  alternates: { canonical: "/delivery" },
};

export default function Page() {
  return <PolicyPage slug="delivery" />;
}
