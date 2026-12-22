import Link from "next/link";
import { OrderNowLink } from "@/components/site/order-now";

export default function NotFound() {
  return (
    <main className="flex min-h-dvh flex-col items-center justify-center gap-5 bg-night px-4 text-center text-white">
      <p className="text-sm font-semibold uppercase tracking-widest text-breeze">Page not found</p>
      <h1 className="text-3xl font-extrabold">This page went off with the light.</h1>
      <p className="max-w-md text-white/85">The page you wanted isn&apos;t here, but the fan still is.</p>
      <OrderNowLink href="/fan/rechargeable-table-fan#order" />
      <Link href="/contact" className="font-semibold text-breeze">Chat with us on WhatsApp</Link>
    </main>
  );
}
