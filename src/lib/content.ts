import "server-only";
import { marked } from "marked";
import sanitizeHtml from "sanitize-html";
import { formatNaira } from "@/lib/money";
import type { DeliveryOption } from "@/lib/data/types";

/** Replace {{fee:<area name>}} with the live delivery fee for that area. */
export function fillFeeTokens(text: string, options: DeliveryOption[]): string {
  return text.replace(/\{\{fee:([^}]+)\}\}/g, (_, area: string) => {
    const option = options.find((o) => o.area_name.toLowerCase() === area.trim().toLowerCase());
    return option ? formatNaira(option.fee_kobo) : `[NEED FACT: delivery fee for ${area.trim()}]`;
  });
}

// Square-bracket placeholders the owner still has to fill in, e.g.
// [model name] or [NEED FACT: charge time]. Not followed by "(" so Markdown
// links are left alone.
const PLACEHOLDER = /\[((?:NEED FACT|TO CONFIRM|ASK ME)[^\]]*|[a-z][a-z0-9 /,'-]{1,60})\](?!\()/g;

export function hasPlaceholders(text: string): boolean {
  return new RegExp(PLACEHOLDER.source).test(text);
}

const SANITIZE: sanitizeHtml.IOptions = {
  allowedTags: [
    "h2", "h3", "h4", "p", "ul", "ol", "li", "strong", "em", "a", "blockquote",
    "table", "thead", "tbody", "tr", "th", "td", "br", "hr", "mark", "code",
  ],
  allowedAttributes: { a: ["href", "rel"], mark: ["class"], th: ["align"], td: ["align"] },
  allowedSchemes: ["https", "mailto", "tel"],
  transformTags: {
    a: sanitizeHtml.simpleTransform("a", { rel: "nofollow noopener" }),
  },
};

/**
 * Render owner-editable Markdown to safe HTML: fees filled in, placeholders
 * highlighted, everything sanitised (no scripts, styles or event handlers).
 */
export function renderMarkdown(markdown: string, options: DeliveryOption[] = []): string {
  const filled = fillFeeTokens(markdown, options);
  const html = marked.parse(filled, { async: false, gfm: true }) as string;
  const highlighted = html.replace(PLACEHOLDER, (match) => `<mark class="placeholder">${match}</mark>`);
  return sanitizeHtml(highlighted, SANITIZE);
}
