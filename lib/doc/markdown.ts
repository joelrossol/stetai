import { safeUrl } from "@/lib/url";
import type { DocMark, DocNode } from "./model";

/** Reads everyday Markdown into a document: headings, paragraphs, lists, quotes, rules, emphasis and links. */
export function fromMarkdown(md: string): DocNode {
  const lines = md.replace(/\r\n?/g, "\n").split("\n");
  const out: DocNode[] = [];
  let i = 0;
  const para = (text: string): DocNode => ({ type: "paragraph", ...(text.trim() ? { content: inline(text.trim()) } : {}) });
  while (i < lines.length) {
    const line = lines[i];
    if (!line.trim()) {
      i++;
      continue;
    }
    const h = line.match(/^(#{1,6})\s+(.*?)\s*#*$/);
    if (h) {
      out.push({ type: "heading", attrs: { level: h[1].length <= 2 ? 2 : 3 }, content: inline(h[2]) });
      i++;
      continue;
    }
    if (/^\s*([-*_])(\s*\1){2,}\s*$/.test(line)) {
      out.push({ type: "horizontalRule" });
      i++;
      continue;
    }
    if (/^\s*>/.test(line)) {
      const buf: string[] = [];
      while (i < lines.length && /^\s*>/.test(lines[i])) buf.push(lines[i++].replace(/^\s*>\s?/, ""));
      out.push({ type: "blockquote", content: fromMarkdown(buf.join("\n")).content });
      continue;
    }
    const item = /^\s*([-*+]|\d+[.)])\s+/;
    if (item.test(line)) {
      const ordered = /^\s*\d/.test(line);
      const items: DocNode[] = [];
      while (i < lines.length && item.test(lines[i]) && /^\s*\d/.test(lines[i]) === ordered) {
        let text = lines[i++].replace(item, "");
        while (i < lines.length && lines[i].trim() && /^\s{2,}/.test(lines[i]) && !item.test(lines[i]))
          text += " " + lines[i++].trim();
        items.push({ type: "listItem", content: [para(text)] });
      }
      out.push({ type: ordered ? "orderedList" : "bulletList", content: items });
      continue;
    }
    const buf: string[] = [];
    while (i < lines.length && lines[i].trim() && !/^(#{1,6}\s|\s*>)/.test(lines[i]) && !item.test(lines[i]))
      buf.push(lines[i++]);
    out.push(para(buf.join(" ")));
  }
  return { type: "doc", content: out.length ? out : [{ type: "paragraph" }] };
}

const INLINE =
  /\*\*([^*]+)\*\*|__([^_]+)__|\*([^*\n]+)\*|(?<![\p{L}\p{N}])_([^_\n]+)_(?![\p{L}\p{N}])|\[([^\]]+)\]\(([^)\s]+)\)|`([^`]+)`/u;

function inline(text: string, marks: DocMark[] = []): DocNode[] {
  const node = (t: string): DocNode[] =>
    t ? [{ type: "text", text: t.replace(/\\([\\`*_[\]<>])/g, "$1"), ...(marks.length ? { marks } : {}) }] : [];
  const m = text.match(INLINE);
  if (!m || m.index === undefined || text[m.index - 1] === "\\") return node(text);
  const before = node(text.slice(0, m.index));
  const after = inline(text.slice(m.index + m[0].length), marks);
  const bold = m[1] ?? m[2];
  const italic = m[3] ?? m[4];
  let mid: DocNode[];
  if (bold) mid = inline(bold, [...marks, { type: "bold" }]);
  else if (italic) mid = inline(italic, [...marks, { type: "italic" }]);
  else if (m[5])
    mid = safeUrl(m[6]) ? inline(m[5], [...marks, { type: "link", attrs: { href: safeUrl(m[6]) } }]) : inline(m[5], marks);
  else mid = [{ type: "text", text: m[7], marks: [...marks, { type: "code" }] }];
  return [...before, ...mid, ...after];
}
