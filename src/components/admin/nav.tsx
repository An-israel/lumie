"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

const LINKS: { href: string; label: string; owner?: boolean }[] = [
  { href: "/admin", label: "Overview" },
  { href: "/admin/analytics", label: "Analytics" },
  { href: "/admin/orders", label: "Orders" },
  { href: "/admin/unpaid", label: "Didn't pay" },
  { href: "/admin/products", label: "Products" },
  { href: "/admin/zones", label: "Delivery zones", owner: true },
  { href: "/admin/content", label: "Content", owner: true },
  { href: "/admin/payments", label: "Payments" },
  { href: "/admin/customers", label: "Customers" },
  { href: "/admin/messages", label: "Messages" },
  { href: "/admin/settings", label: "Settings", owner: true },
  { href: "/admin/staff", label: "Staff", owner: true },
  { href: "/admin/audit", label: "Audit log", owner: true },
  { href: "/admin/system", label: "System", owner: true },
  { href: "/admin/launch", label: "Launch checklist", owner: true },
];

export function AdminNav({ isOwner }: { isOwner: boolean }) {
  const path = usePathname();
  return (
    <nav aria-label="Admin" className="overflow-x-auto">
      <ul className="flex gap-1 whitespace-nowrap lg:flex-col">
        {LINKS.filter((link) => isOwner || !link.owner).map((link) => {
          const active = link.href === "/admin" ? path === "/admin" : path.startsWith(link.href);
          return (
            <li key={link.href}>
              <Link
                href={link.href}
                aria-current={active ? "page" : undefined}
                className={`flex min-h-tap items-center rounded-lg px-3 font-semibold no-underline ${active ? "bg-night text-white" : "text-ink hover:bg-white"}`}
              >
                {link.label}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
