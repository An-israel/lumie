import Link from "next/link";

/** The call to action. White text on brand blue passes WCAG AA (4.83:1). */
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
