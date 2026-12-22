import { z } from "zod";
import { normaliseNigerianPhone } from "@/lib/phone";

// Checkout form rules, shared by the form (instant feedback) and the server
// (the source of truth). Phone numbers are normalised to +234…
export const UNLISTED_AREA = "__unlisted__";

const phone = (label: string) =>
  z
    .string()
    .trim()
    .min(1, `Please enter your ${label}.`)
    .transform((value, ctx) => {
      const normalised = normaliseNigerianPhone(value);
      if (!normalised) {
        ctx.addIssue({ code: "custom", message: `Please enter a Nigerian ${label}, e.g. 0803 123 4567.` });
        return z.NEVER;
      }
      return normalised;
    });

export const checkoutSchema = z
  .object({
    idempotencyKey: z.string().min(16).max(100),
    customerName: z.string().trim().min(2, "Please enter your full name.").max(120),
    phone: phone("phone number"),
    // Optional (defaults to the phone number); normalised to +234… like the phone.
    whatsapp: z
      .string()
      .trim()
      .max(30)
      .optional()
      .default("")
      .transform((value) => (value ? (normaliseNigerianPhone(value) ?? `invalid:${value}`) : "")),
    email: z.union([z.literal(""), z.email("Please enter a valid email address.")]).optional().default(""),
    areaId: z.string().min(1, "Please choose your delivery area."),
    areaUnlisted: z.string().trim().max(120).optional().default(""),
    address: z.string().trim().min(5, "Please enter your street address.").max(300),
    landmark: z.string().trim().max(200).optional().default(""),
    note: z.string().trim().max(500).optional().default(""),
    paymentMethod: z.enum(["cod", "paystack"], { message: "Please choose how you'll pay." }),
    lines: z
      .array(z.object({ productId: z.uuid(), quantity: z.number().int().min(1).max(20) }))
      .min(1, "Your cart is empty.")
      .max(20),
  })
  .superRefine((value, ctx) => {
    if (value.areaId === UNLISTED_AREA && value.areaUnlisted.length < 2) {
      ctx.addIssue({ code: "custom", path: ["areaUnlisted"], message: "Please type your area." });
    }
    if (value.areaId !== UNLISTED_AREA && !z.uuid().safeParse(value.areaId).success) {
      ctx.addIssue({ code: "custom", path: ["areaId"], message: "Please choose your delivery area." });
    }
    if (value.whatsapp.startsWith("invalid:")) {
      ctx.addIssue({ code: "custom", path: ["whatsapp"], message: "Please enter a Nigerian WhatsApp number." });
    }
    if (value.paymentMethod === "paystack" && !value.email) {
      ctx.addIssue({ code: "custom", path: ["email"], message: "Please add your email to pay online (Paystack needs it)." });
    }
  });

export type CheckoutInput = z.input<typeof checkoutSchema>;
export type CheckoutData = z.output<typeof checkoutSchema>;
export type CheckoutField =
  | "customerName" | "phone" | "whatsapp" | "email" | "areaId" | "areaUnlisted"
  | "address" | "landmark" | "note" | "paymentMethod" | "lines";

/** First error message per field, for the form. */
export function fieldErrors(error: z.ZodError): Partial<Record<CheckoutField, string>> {
  const out: Partial<Record<CheckoutField, string>> = {};
  for (const issue of error.issues) {
    const field = issue.path[0] as CheckoutField | undefined;
    if (field && !out[field]) out[field] = issue.message;
  }
  return out;
}
