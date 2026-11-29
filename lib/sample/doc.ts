import type { DocNode } from "@/lib/doc/model";

/** Sample text marks italics with *asterisks*. */
function inline(x: string): DocNode[] {
  return x
    .split(/(\*[^*]+\*)/)
    .filter(Boolean)
    .map((t) =>
      t.startsWith("*") ? { type: "text", text: t.slice(1, -1), marks: [{ type: "italic" }] } : { type: "text", text: t },
    );
}

export const sampleDoc = (blocks: { t: string; x: string }[]): DocNode => ({
  type: "doc",
  content: blocks.length
    ? blocks.map((b) =>
        b.t === "h2"
          ? { type: "heading", attrs: { level: 2 }, content: inline(b.x) }
          : { type: "paragraph", content: inline(b.x) },
      )
    : [{ type: "paragraph" }],
});
