import { Fragment } from "react";

/** Renders plain text with simple Markdown (headings, bullet lists, paragraphs, bold) as real elements. No HTML is ever injected. */
export function Prose({ text }: { text: string }) {
  const blocks = text.replace(/\r\n/g, "\n").split(/\n{2,}/);
  const inline = (s: string) => s.split(/(\*\*[^*]+\*\*)/g).map((part, i) => (part.startsWith("**") && part.endsWith("**") ? <strong key={i}>{part.slice(2, -2)}</strong> : <Fragment key={i}>{part}</Fragment>));
  return (
    <div className="space-y-4 text-[15px] leading-relaxed text-muted">
      {blocks.map((b, i) => {
        const t = b.trim();
        if (t.startsWith("## ")) return <h2 key={i} className="pt-2 text-lg font-semibold text-fg">{t.slice(3)}</h2>;
        if (t.startsWith("# ")) return <h2 key={i} className="pt-2 text-xl font-semibold text-fg">{t.slice(2)}</h2>;
        const lines = t.split("\n");
        if (lines.every((l) => /^\s*[-*] /.test(l))) return <ul key={i} className="list-disc space-y-1 pl-5">{lines.map((l, j) => <li key={j}>{inline(l.replace(/^\s*[-*] /, ""))}</li>)}</ul>;
        return <p key={i} className="whitespace-pre-line">{inline(t)}</p>;
      })}
    </div>
  );
}
