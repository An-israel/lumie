import type { Metadata } from "next";
import { TrackForm } from "./track-form";

export const metadata: Metadata = {
  title: "Track my order",
  description: "Track your Lumie order with your order number and phone number.",
  robots: { index: false },
};

export default function TrackPage() {
  return (
    <div className="mx-auto max-w-md px-4 py-10">
      <h1 className="text-3xl font-extrabold">Track my order</h1>
      <p className="mt-2 text-muted">Enter the order number from your confirmation and the phone number you ordered with.</p>
      <div className="mt-6">
        <TrackForm />
      </div>
    </div>
  );
}
