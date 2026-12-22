// Cache tags used by the public pages. When the admin changes data, the
// matching tags are revalidated so every affected page refreshes.
export const CACHE_TAGS = {
  products: "products",
  product: (slug: string) => `product:${slug}`,
  zones: "zones",
  faqs: "faqs",
  page: (slug: string) => `page:${slug}`,
  settings: "settings",
} as const;
