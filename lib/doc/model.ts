/** The stored document is the editor's own JSON. These helpers read it without the editor. */

export interface DocMark {
  type: string;
  attrs?: Record<string, unknown>;
}

export interface DocNode {
  type: string;
  attrs?: Record<string, unknown>;
  content?: DocNode[];
  marks?: DocMark[];
  text?: string;
}

export interface Block {
  index: number;
  type: string;
  level: number;
  text: string;
  /** Character ranges a review must never change: locked text and direct quotations. */
  locked: [number, number][];
}

export const emptyDoc = (): DocNode => ({ type: "doc", content: [{ type: "paragraph" }] });

/** Nodes that hold a line of text. Everything else is a container, or stands alone. */
const TEXT_BLOCKS = new Set(["paragraph", "heading", "pullQuote", "sourceQuote", "figure"]);

const inlineText = (n: DocNode): string => (n.text != null ? n.text : n.type === "hardBreak" ? "\n" : "");

function quotedRanges(text: string): [number, number][] {
  const out: [number, number][] = [];
  for (const m of text.matchAll(/[“"]([^”"]{12,})[”"]/g)) out.push([m.index, m.index + m[0].length]);
  return out;
}

/** Every text block in reading order, numbered from 0. Claude and the editor use the same numbers. */
export function blocksOf(doc: DocNode): Block[] {
  const out: Block[] = [];
  const walk = (n: DocNode) => {
    if (TEXT_BLOCKS.has(n.type)) {
      let text = "";
      const locked: [number, number][] = [];
      for (const c of n.content ?? []) {
        const t = inlineText(c);
        if (c.marks?.some((m) => m.type === "locked")) locked.push([text.length, text.length + t.length]);
        text += t;
      }
      if (n.type === "sourceQuote") locked.push([0, text.length]);
      out.push({
        index: out.length,
        type: n.type,
        level: Number(n.attrs?.level ?? 0),
        text,
        locked: [...locked, ...quotedRanges(text)],
      });
      return;
    }
    n.content?.forEach(walk);
  };
  walk(doc);
  return out;
}

export function docText(doc: DocNode): string {
  return blocksOf(doc)
    .map((b) => b.text)
    .filter(Boolean)
    .join("\n\n");
}

export const countWords = (s: string): number => s.trim().match(/\S+/g)?.length ?? 0;

export function docWords(doc: DocNode): number {
  return blocksOf(doc).reduce((n, b) => n + (b.type === "figure" ? 0 : countWords(b.text)), 0);
}

export function excerptOf(doc: DocNode): string {
  const b = blocksOf(doc).find((x) => x.type === "paragraph" && x.text.trim());
  return b ? b.text.trim().slice(0, 220) : "";
}

/** Walks the document for uploaded file ids, so unused uploads can be told apart from used ones. */
export function imagesOf(doc: DocNode): string[] {
  const out: string[] = [];
  const walk = (n: DocNode) => {
    if (n.type === "figure" && typeof n.attrs?.src === "string") out.push(n.attrs.src);
    n.content?.forEach(walk);
  };
  walk(doc);
  return out;
}

export const numberedText = (doc: DocNode): string =>
  blocksOf(doc)
    .filter((b) => b.text.trim())
    .map(
      (b) =>
        `[${b.index}]${b.type === "heading" ? ` (heading)` : b.type === "pullQuote" ? " (pull quote)" : b.type === "sourceQuote" ? " (quoted source, locked)" : b.type === "figure" ? " (image caption)" : ""} ${b.text}`,
    )
    .join("\n\n");
