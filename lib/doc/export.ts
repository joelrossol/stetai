import { PIECE_TYPES } from "@/lib/catalog";
import type { Piece } from "@/lib/types";
import { safeUrl } from "@/lib/url";
import type { DocMark, DocNode } from "./model";

type Head = Pick<Piece, "title" | "dek" | "doc"> &
  Partial<Pick<Piece, "type" | "status" | "labels" | "createdAt" | "updatedAt" | "publishedAt" | "kicker" | "work" | "issue">>;

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const mdEsc = (s: string) => s.replace(/([\\`*_[\]<>])/g, "\\$1");
const href = (m: DocMark) => safeUrl(String(m.attrs?.href ?? ""));
const attr = (n: DocNode, k: string) => String(n.attrs?.[k] ?? "");

/** Footnotes live beside the words they explain. Exports number them and gather them at the end. */
class Notes {
  list: string[] = [];
  add(text: string): number {
    return this.list.push(text);
  }
}

/* ---------- Markdown ---------- */

function mdInline(n: DocNode, notes: Notes): string {
  if (n.type === "hardBreak") return "  \n";
  if (n.type === "footnote") return `[^${notes.add(attr(n, "text"))}]`;
  let s = mdEsc(n.text ?? "");
  // Marks hug the words, not the spaces around them, or Markdown won't read them.
  const [, lead, core, tail] = s.match(/^(\s*)([\s\S]*?)(\s*)$/) ?? ["", "", s, ""];
  if (!core) return s;
  s = core;
  for (const m of n.marks ?? []) {
    if (m.type === "code") s = `\`${n.text?.trim() ?? ""}\``;
    if (m.type === "bold") s = `**${s}**`;
    if (m.type === "italic") s = `*${s}*`;
    if (m.type === "strike") s = `~~${s}~~`;
    if (m.type === "link" && href(m)) s = `[${s}](${href(m)})`;
  }
  return lead + s + tail;
}

const mdText = (n: DocNode, notes: Notes) => (n.content ?? []).map((c) => mdInline(c, notes)).join("");

function mdBlock(n: DocNode, notes: Notes, image: (src: string) => string, depth = 0): string {
  const kids = () => (n.content ?? []).map((c) => mdBlock(c, notes, image, depth)).filter(Boolean);
  switch (n.type) {
    case "paragraph":
      return mdText(n, notes);
    case "heading":
      return `${"#".repeat(Math.min(6, Number(n.attrs?.level ?? 2)))} ${mdText(n, notes)}`;
    case "blockquote":
      return kids()
        .join("\n\n")
        .split("\n")
        .map((l) => `> ${l}`.trimEnd())
        .join("\n");
    case "pullQuote":
      return `> **${mdText(n, notes)}**`;
    case "sourceQuote":
      return `> ${mdText(n, notes)}\n>\n> ${[attr(n, "source"), attr(n, "title")].filter(Boolean).join(", ")}${safeUrl(attr(n, "url")) ? ` (${safeUrl(attr(n, "url"))})` : ""}`;
    case "bulletList":
    case "orderedList":
      return (n.content ?? [])
        .map((li, i) => {
          const mark = n.type === "orderedList" ? `${Number(n.attrs?.start ?? 1) + i}. ` : "- ";
          const body = (li.content ?? []).map((c) => mdBlock(c, notes, image, depth + 1)).join("\n");
          return mark + body.split("\n").join("\n" + " ".repeat(mark.length));
        })
        .join("\n");
    case "horizontalRule":
      return "---";
    case "codeBlock":
      return "```\n" + (n.content ?? []).map((c) => c.text ?? "").join("") + "\n```";
    case "figure": {
      const cap = mdText(n, notes);
      return `![${mdEsc(attr(n, "alt"))}](${image(attr(n, "src"))})${cap ? `\n*${cap}*` : ""}`;
    }
    case "embed":
      return safeUrl(attr(n, "url")) ? `[${mdEsc(attr(n, "title"))}](${safeUrl(attr(n, "url"))})` : mdEsc(attr(n, "title"));
    default:
      return kids().join("\n\n");
  }
}

export function toMarkdown(p: Head, opts: { frontmatter?: boolean; image?: (src: string) => string } = {}): string {
  const notes = new Notes();
  const body = (p.doc.content ?? []).map((n) => mdBlock(n, notes, opts.image ?? ((s) => s))).filter(Boolean);
  const foot = notes.list.map((t, i) => `[^${i + 1}]: ${t}`);
  const q = (s: string) => JSON.stringify(s);
  const front = opts.frontmatter
    ? [
        "---",
        `title: ${q(p.title)}`,
        p.dek ? `subtitle: ${q(p.dek)}` : "",
        p.type ? `type: ${q(PIECE_TYPES[p.type].name)}` : "",
        p.status ? `status: ${q(p.status)}` : "",
        p.labels?.length ? `labels: [${p.labels.map(q).join(", ")}]` : "",
        p.createdAt ? `created: ${p.createdAt}` : "",
        p.updatedAt ? `updated: ${p.updatedAt}` : "",
        p.publishedAt ? `published: ${p.publishedAt}` : "",
        "---",
      ]
        .filter(Boolean)
        .join("\n") + "\n\n"
    : "";
  return (
    front +
    [`# ${mdEsc(p.title || "Untitled")}`, p.dek ? `*${mdEsc(p.dek)}*` : "", ...body, foot.join("\n")]
      .filter(Boolean)
      .join("\n\n") +
    "\n"
  );
}

/* ---------- HTML ---------- */

const EMAIL: Record<string, string> = {
  p: "margin:0 0 18px",
  h2: "font-size:24px;line-height:1.25;margin:30px 0 10px",
  h3: "font-size:19px;line-height:1.3;margin:24px 0 8px",
  blockquote: "margin:22px 0;padding-left:18px;border-left:3px solid #c9cec5",
  aside:
    "font-size:24px;line-height:1.3;border-top:2px solid #62305a;border-bottom:2px solid #62305a;padding:16px 0;margin:26px 0;text-align:center",
  img: "display:block;width:100%;height:auto",
  figcaption: "font-size:14px;color:#6d776f;padding-top:6px",
  a: "color:#62305a",
  hr: "border:0;border-top:1px solid #c9cec5;margin:28px 0",
};

interface HtmlOpts {
  email?: boolean;
  image?: (src: string) => string;
}

export function toHtml(p: Head, opts: HtmlOpts = {}): string {
  const notes = new Notes();
  const image = opts.image ?? ((s: string) => s);
  const st = (tag: string) => (opts.email && EMAIL[tag] ? ` style="${EMAIL[tag]}"` : "");

  const inline = (n: DocNode): string => {
    if (n.type === "hardBreak") return "<br>";
    if (n.type === "footnote") {
      const i = notes.add(attr(n, "text"));
      return opts.email ? `<sup>${i}</sup>` : `<sup id="fnref-${i}"><a href="#fn-${i}">${i}</a></sup>`;
    }
    let s = esc(n.text ?? "");
    for (const m of n.marks ?? []) {
      if (m.type === "code") s = `<code>${s}</code>`;
      if (m.type === "bold") s = `<strong>${s}</strong>`;
      if (m.type === "italic") s = `<em>${s}</em>`;
      if (m.type === "underline") s = `<u>${s}</u>`;
      if (m.type === "strike") s = `<s>${s}</s>`;
      if (m.type === "link" && href(m)) s = `<a href="${esc(href(m)!)}"${st("a")}>${s}</a>`;
    }
    return s;
  };
  const text = (n: DocNode) => (n.content ?? []).map(inline).join("");
  const block = (n: DocNode): string => {
    const kids = () => (n.content ?? []).map(block).filter(Boolean).join("\n");
    switch (n.type) {
      case "paragraph":
        return n.content?.length ? `<p${st("p")}>${text(n)}</p>` : "";
      case "heading": {
        const h = Number(n.attrs?.level ?? 2) <= 2 ? "h2" : "h3";
        return `<${h}${st(h)}>${text(n)}</${h}>`;
      }
      case "blockquote":
        return `<blockquote${st("blockquote")}>${kids()}</blockquote>`;
      case "pullQuote":
        return `<aside${opts.email ? "" : ` class="pullquote"`}${st("aside")}>${text(n)}</aside>`;
      case "sourceQuote": {
        const u = safeUrl(attr(n, "url"));
        const cite = esc([attr(n, "source"), attr(n, "title")].filter(Boolean).join(", "));
        return `<blockquote${u ? ` cite="${esc(u)}"` : ""}${st("blockquote")}><p>${text(n)}</p>${cite ? `<footer><cite>${u ? `<a href="${esc(u)}"${st("a")}>${cite}</a>` : cite}</cite></footer>` : ""}</blockquote>`;
      }
      case "bulletList":
        return `<ul>${kids()}</ul>`;
      case "orderedList":
        return `<ol${Number(n.attrs?.start ?? 1) > 1 ? ` start="${Number(n.attrs?.start)}"` : ""}>${kids()}</ol>`;
      case "listItem":
        return `<li>${(n.content ?? []).map((c) => (c.type === "paragraph" ? text(c) : block(c))).join("")}</li>`;
      case "horizontalRule":
        return `<hr${st("hr")}>`;
      case "codeBlock":
        return `<pre><code>${esc((n.content ?? []).map((c) => c.text ?? "").join(""))}</code></pre>`;
      case "figure": {
        const cap = text(n);
        return `<figure${attr(n, "size") && !opts.email ? ` class="${esc(attr(n, "size"))}"` : ""}><img src="${esc(image(attr(n, "src")))}" alt="${esc(attr(n, "alt"))}"${st("img")}>${cap ? `<figcaption${st("figcaption")}>${cap}</figcaption>` : ""}</figure>`;
      }
      case "embed": {
        const u = safeUrl(attr(n, "url"));
        return u ? `<p${st("p")}><a href="${esc(u)}"${st("a")}>${esc(attr(n, "title"))}</a></p>` : "";
      }
      default:
        return kids();
    }
  };

  const body = (p.doc.content ?? []).map(block).filter(Boolean).join("\n");
  const foot = notes.list.length
    ? opts.email
      ? notes.list.map((t, i) => `<p style="font-size:14px;margin:0 0 8px">${i + 1}. ${esc(t)}</p>`).join("\n")
      : `<section class="footnotes">\n<ol>\n${notes.list.map((t, i) => `<li id="fn-${i + 1}">${esc(t)} <a href="#fnref-${i + 1}" aria-label="Back to the text">↩</a></li>`).join("\n")}\n</ol>\n</section>`
    : "";
  if (opts.email)
    return `<!doctype html>
<html lang="en">
<head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${esc(p.title)}</title></head>
<body style="margin:0;background:#ffffff">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td align="center" style="padding:24px 16px">
<table role="presentation" width="600" cellpadding="0" cellspacing="0" style="max-width:600px;width:100%"><tr><td style="font-family:Georgia,'Times New Roman',serif;font-size:18px;line-height:1.6;color:#1f2621">
<h1 style="font-size:34px;line-height:1.15;margin:0 0 10px">${esc(p.title)}</h1>
${p.dek ? `<p style="font-style:italic;color:#4b554d;margin:0 0 24px">${esc(p.dek)}</p>\n` : ""}${body}
${foot}
</td></tr></table>
</td></tr></table>
</body>
</html>
`;
  return `<article>\n<h1>${esc(p.title)}</h1>\n${p.dek ? `<p class="dek">${esc(p.dek)}</p>\n` : ""}${body}${foot ? `\n${foot}` : ""}\n</article>\n`;
}
