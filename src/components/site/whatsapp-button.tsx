import { whatsappLink } from "@/lib/whatsapp";

function WhatsAppIcon({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" className={className} fill="currentColor">
      <path d="M12 2a10 10 0 0 0-8.6 15.1L2 22l5-1.3A10 10 0 1 0 12 2Zm0 18.2a8.2 8.2 0 0 1-4.2-1.2l-.3-.2-3 .8.8-2.9-.2-.3A8.2 8.2 0 1 1 12 20.2Zm4.5-6.1c-.2-.1-1.5-.7-1.7-.8-.2-.1-.4-.1-.6.1l-.8 1c-.1.2-.3.2-.5.1a6.7 6.7 0 0 1-3.3-2.9c-.3-.4.2-.4.6-1.3.1-.2 0-.3 0-.4l-.8-1.8c-.2-.5-.4-.4-.6-.4h-.5a1 1 0 0 0-.7.3 3 3 0 0 0-.9 2.2 5.2 5.2 0 0 0 1.1 2.8 11.9 11.9 0 0 0 4.6 4c1.7.7 2.4.8 3.2.7.5-.1 1.5-.6 1.7-1.2.2-.6.2-1.1.2-1.2-.1-.1-.3-.2-.5-.3Z" />
    </svg>
  );
}

/**
 * Floating WhatsApp button on every page. A plain link, not a third-party
 * widget. `raised` lifts it above the sticky "Order now" bar so it never
 * covers the order button. Until the number is supplied it links to /contact.
 */
export function WhatsAppButton({
  number,
  message,
  raised = false,
}: {
  number: string | null;
  message: string;
  raised?: boolean;
}) {
  const href = whatsappLink(number, message) ?? "/contact";
  return (
    <a
      href={href}
      target={href.startsWith("https") ? "_blank" : undefined}
      rel="noopener"
      aria-label="Chat with Lumie on WhatsApp"
      className={`fixed right-4 z-40 flex h-14 w-14 items-center justify-center rounded-full bg-action text-white shadow-lg ring-2 ring-white hover:brightness-110 ${
        raised ? "bottom-24" : "bottom-4"
      }`}
    >
      <WhatsAppIcon className="h-7 w-7" />
    </a>
  );
}

/** Inline "Chat on WhatsApp" link with a prefilled message. */
export function WhatsAppLink({
  number,
  message,
  children,
  className,
}: {
  number: string | null;
  message: string;
  children: React.ReactNode;
  className?: string;
}) {
  const href = whatsappLink(number, message) ?? "/contact";
  return (
    <a href={href} target={href.startsWith("https") ? "_blank" : undefined} rel="noopener" className={className}>
      {children}
    </a>
  );
}
