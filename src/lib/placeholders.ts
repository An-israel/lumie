// Notes only the owner can resolve: buyers must never see them. One list
// used by the public pages (hide), the admin (block publishing) and tests.
// Mirrors public.product_publish_missing() in the database.

export const PLACEHOLDER_PATTERNS: RegExp[] = [
  /\[[^\]]*\](?!\()/, // [model name], [NEED FACT: …]; Markdown links [text](url) are fine
  /need fact/i,
  /\bTO CONFIRM\b/, // capitals only: "we call to confirm your order" is ordinary text
  /\bTBC\b/i,
  /supplier.s figure/i,
  /to be checked/i,
  /owner to approve/i,
  /lawyer to check/i,
];

export function hasPlaceholderText(text: string): boolean {
  return PLACEHOLDER_PATTERNS.some((pattern) => pattern.test(text));
}

const LIST_ITEM = /^\s*([-*+]|\d+[.)])\s/;
const TABLE_ROW = /^\s*\|/;
const TABLE_DIVIDER = /^\s*\|?\s*:?-{3,}/;

/**
 * Remove every part of owner-written Markdown that still holds a placeholder
 * or an internal note: whole paragraphs, headings and quotes; single list
 * items and table rows. Headings left with nothing under them and tables
 * left with no rows are removed too. Nothing is invented in their place.
 */
export function stripPlaceholderLines(markdown: string): string {
  const blocks = markdown.replace(/\r\n/g, "\n").split(/\n\s*\n/);
  const kept: string[] = [];
  let dropNextList = false;
  for (const block of blocks) {
    const lines = block.split("\n");
    const isList = lines.every((line) => LIST_ITEM.test(line) || /^\s{2,}\S/.test(line));
    const isTable = lines.every((line) => TABLE_ROW.test(line));
    const introducesList = dropNextList;
    dropNextList = false;
    if ((isList || isTable) && introducesList) {
      // The line introducing this list was unconfirmed ("From the supplier's
      // listing (to be checked):"), so the whole list is unconfirmed too.
      continue;
    }
    if (isList) {
      const items = lines.filter((line) => !hasPlaceholderText(line));
      if (items.some((line) => LIST_ITEM.test(line))) kept.push(items.join("\n"));
    } else if (isTable) {
      const [header, divider, ...rows] = lines;
      const goodRows = rows.filter((line) => !hasPlaceholderText(line));
      if (header && divider && TABLE_DIVIDER.test(divider) && goodRows.length && !hasPlaceholderText(header)) {
        kept.push([header, divider, ...goodRows].join("\n"));
      }
    } else if (!hasPlaceholderText(block)) {
      kept.push(block);
    } else {
      dropNextList = /:\**\s*$/.test(block.trim());
    }
  }
  // Drop headings whose section is now empty (followed by a heading of the
  // same or higher level, or by nothing).
  const level = (block: string) => /^(#{1,6})\s/.exec(block.trim())?.[1].length ?? 0;
  const result = kept.filter((block, i) => {
    const own = level(block);
    if (!own) return true;
    const next = kept.slice(i + 1).find(() => true);
    return next !== undefined && (level(next) === 0 || level(next) > own);
  });
  return result.join("\n\n").trim();
}
