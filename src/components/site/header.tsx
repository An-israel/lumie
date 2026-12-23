import Link from "next/link";
import { CartButton } from "@/components/cart/cart-button";
import { Logo } from "@/components/brand/logo";

const NAV = [
  { href: "/fan/rechargeable-table-fan", label: "The fan" },
  { href: "/delivery", label: "Delivery" },
  { href: "/faq", label: "FAQ" },
  { href: "/contact", label: "Contact" },
];

export function SiteHeader({ announcement }: { announcement: string | null }) {
  return (
    <header className="bg-night text-white">
      {announcement && (
        <p className="bg-breeze-strong px-4 py-2 text-center text-sm font-medium text-white">{announcement}</p>
      )}
      <div className="mx-auto flex max-w-5xl items-center justify-between gap-4 px-4 py-3">
        <Link href="/" aria-label="Lumie home" className="flex min-h-tap items-center text-xl text-white no-underline">
          <Logo />
        </Link>
        <nav aria-label="Main">
          <ul className="flex items-center gap-1 text-sm sm:gap-4 sm:text-base">
            {NAV.map((item) => (
              <li key={item.href} className={item.href === "/contact" || item.href === "/delivery" ? "hidden sm:block" : undefined}>
                <Link href={item.href} className="flex min-h-tap items-center px-2 text-white/90 no-underline hover:text-white">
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
