import Link from "next/link";

/** The single green call to action. Night text on green passes WCAG AA (6.68:1). */
export function OrderNowLink({
  href,
  children = "Order now",
  className = "",
}: {
  href: string;
  children?: React.ReactNode;
  className?: string;
}) {
  return (
    <Link
      href={href}
      className={`inline-flex min-h-tap items-center justify-center rounded-full bg-action px-8 text-lg font-bold text-action-ink no-underline shadow-sm hover:brightness-95 ${className}`}
    >
      {children}
    </Link>
  );
}
