import "server-only";
import { marked } from "marked";
import sanitizeHtml from "sanitize-html";
import { formatNaira } from "@/lib/money";
import type { DeliveryOption } from "@/lib/data/types";
import { hasPlaceholderText, stripPlaceholderLines } from "@/lib/placeholders";

export { stripPlaceholderLines };

/** Replace {{fee:<area name>}} with the live delivery fee for that area. */
export function fillFeeTokens(text: string, options: DeliveryOption[]): string {
  return text.replace(/\{\{fee:([^}]+)\}\}/g, (_, area: string) => {
    const option = options.find((o) => o.area_name.toLowerCase() === area.trim().toLowerCase());
    return option ? formatNaira(option.fee_kobo) : `[NEED FACT: delivery fee for ${area.trim()}]`;
  });
}

export function hasPlaceholders(text: string): boolean {
  return hasPlaceholderText(text);
}

const SANITIZE: sanitizeHtml.IOptions = {
  allowedTags: [
    "h2", "h3", "h4", "p", "ul", "ol", "li", "strong", "em", "a", "blockquote",
    "table", "thead", "tbody", "tr", "th", "td", "br", "hr", "code",
  ],
  allowedAttributes: { a: ["href", "rel"], th: ["align"], td: ["align"] },
  allowedSchemes: ["https", "mailto", "tel"],
  transformTags: {
    a: sanitizeHtml.simpleTransform("a", { rel: "nofollow noopener" }),
  },
};

/**
 * Render owner-editable Markdown to safe HTML for buyers: fees filled in,
 * anything still holding a placeholder or internal note removed (an unknown
 * fee becomes a placeholder, so its line goes too), everything sanitised
 * (no scripts, styles or event handlers).
 */
export function renderMarkdown(markdown: string, options: DeliveryOption[] = []): string {
  const filled = stripPlaceholderLines(fillFeeTokens(markdown, options));
  const html = marked.parse(filled, { async: false, gfm: true }) as string;
  return sanitizeHtml(html, SANITIZE);
}
