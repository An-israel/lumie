import { render } from "@react-email/components";
import type { ReactElement } from "react";

/** HTML and a readable plain-text version (tables as rows, headings as written). */
export async function renderEmail(element: ReactElement): Promise<{ html: string; text: string }> {
  const [html, text] = await Promise.all([
    render(element),
    render(element, {
      plainText: true,
      htmlToTextOptions: {
        wordwrap: false,
        selectors: [
          { selector: "table.order-summary", format: "dataTable", options: { colSpacing: 4, maxColumnWidth: 60 } },
          { selector: "h1", options: { uppercase: false } },
          { selector: "img", format: "skip" },
        ],
      },
    }),
  ]);
  return { html, text };
}
