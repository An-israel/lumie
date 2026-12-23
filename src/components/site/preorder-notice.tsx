import { getPublicSettings } from "@/lib/data/catalog";
import { launchDateLabel } from "@/lib/preorder";

/** Shown on pages that describe paying or delivery while pre-orders are open. */
export async function PreorderNotice({ className = "" }: { className?: string }) {
  const launchLabel = launchDateLabel((await getPublicSettings()).launchAt);
  if (!launchLabel) return null;
  return (
    <p className={`rounded-2xl bg-night px-5 py-4 text-white ${className}`}>
      <strong className="text-glow">Pre-order until {launchLabel}.</strong> Orders placed now are paid online and delivered
      from {launchLabel}. Pay on delivery in Lagos starts on {launchLabel}.
    </p>
  );
}
