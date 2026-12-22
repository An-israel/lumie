import Link from "next/link";
import { CartButton } from "@/components/cart/cart-button";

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
        <Link href="/" className="flex min-h-tap items-center gap-2 text-xl font-extrabold tracking-tight text-white no-underline">
          <span aria-hidden="true" className="inline-block h-3 w-3 rounded-full bg-glow shadow-[0_0_12px_#FFC94D]" />
          Lumie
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
