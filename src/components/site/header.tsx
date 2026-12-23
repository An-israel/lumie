import Link from "next/link";
import { CartButton } from "@/components/cart/cart-button";
import { Logo } from "@/components/brand/logo";

const NAV = [
  { href: "/shop", label: "Shop" },
  { href: "/delivery", label: "Delivery" },
  { href: "/faq", label: "FAQ" },
  { href: "/contact", label: "Contact" },
];

export function SiteHeader({ announcement, launchLabel = null }: { announcement: string | null; launchLabel?: string | null }) {
  return (
    <header className="bg-white text-night">
      {launchLabel && (
        <p className="bg-night px-4 py-2 text-center text-sm font-semibold text-white">
          <span className="text-glow">Pre-order now.</span> Lumie launches {launchLabel}. Pay online today, delivery across Lagos from {launchLabel}.
        </p>
      )}
      {announcement && (
        <p className="bg-breeze-strong px-4 py-2 text-center text-sm font-medium text-white">{announcement}</p>
      )}
      <div className="mx-auto flex max-w-6xl items-center justify-between gap-4 px-4 py-3">
        <Link href="/" aria-label="Lumie home" className="flex min-h-tap items-center text-xl text-night no-underline">
          <Logo markClassName="text-action" />
        </Link>
        <nav aria-label="Main">
          <ul className="flex items-center gap-1 text-sm sm:gap-4 sm:text-base">
            {NAV.map((item) => (
              <li key={item.href} className={item.href === "/contact" || item.href === "/delivery" ? "hidden sm:block" : undefined}>
                <Link href={item.href} className="flex min-h-tap items-center px-2 font-medium text-ink no-underline hover:text-action">
                  {item.label}
                </Link>
              </li>
            ))}
          </ul>
        </nav>
        <CartButton />
      </div>
    </header>
  );
}
