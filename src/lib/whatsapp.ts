import { toWhatsAppDigits } from "@/lib/phone";

/** wa.me click-to-chat link with a prefilled message, or null when no number is set yet. */
export function whatsappLink(number: string | null, message: string): string | null {
  if (!number) return null;
  return `https://wa.me/${toWhatsAppDigits(number)}?text=${encodeURIComponent(message)}`;
}
