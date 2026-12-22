export type Brand = {
  businessName: string;
  siteUrl: string;
  /** +234… or null until the owner supplies it (then links go to /contact). */
  whatsappNumber: string | null;
};

export type EmailOrder = {
  number: string;
  customerName: string;
  phone: string;
  whatsapp: string;
  email: string | null;
  items: { name: string; quantity: number; lineTotalKobo: number }[];
  subtotalKobo: number;
  deliveryFeeKobo: number | null;
  totalKobo: number;
  areaLabel: string;
  zoneName: string | null;
  deliveryTimeText: string | null;
  address: string;
  landmark: string | null;
  note: string | null;
  paymentMethod: "cod" | "paystack";
  paymentStatus: string;
  status: string;
  riderName: string | null;
  riderPhone: string | null;
  cancelReason: string | null;
  /** Customer's own order page (thank-you page with its secret key). */
  orderUrl: string;
  adminUrl: string;
};
