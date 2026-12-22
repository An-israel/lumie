// Renders HTML produced by renderMarkdown (src/lib/content.ts), which is
// sanitised; never pass unsanitised HTML here.
export function Prose({ html, className = "" }: { html: string; className?: string }) {
  return <div className={`prose-lumie ${className}`} dangerouslySetInnerHTML={{ __html: html }} />;
}
