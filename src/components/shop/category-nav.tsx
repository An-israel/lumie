import Link from "next/link";
import { CATEGORIES } from "@/lib/catalog/categories";

/** Chips to move between shop sections. The current one is marked for screen readers. */
export function CategoryNav({ current }: { current?: string }) {
  const items = [{ slug: "", name: "All" }, ...CATEGORIES];
  return (
    <nav aria-label="Product types" className="-mx-4 overflow-x-auto px-4">
      <ul className="flex gap-2 whitespace-nowrap">
        {items.map((c) => {
          const active = (current ?? "") === c.slug;
          return (
            <li key={c.slug || "all"}>
              <Link
                href={c.slug ? `/shop/${c.slug}` : "/shop"}
                aria-current={active ? "page" : undefined}
                className={`inline-flex min-h-tap items-center rounded-full border px-4 text-sm font-semibold no-underline ${
                  active ? "border-action bg-action text-white" : "border-mist bg-white text-ink hover:border-action"
                }`}
              >
                {c.name}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
