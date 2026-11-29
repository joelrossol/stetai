import { describe, expect, it } from "vitest";
import { toHtml, toMarkdown } from "@/lib/doc/export";
import { fromMarkdown } from "@/lib/doc/markdown";
import { docText, docWords, type DocNode } from "@/lib/doc/model";

const t = (text: string, ...marks: string[]): DocNode => ({
  type: "text",
  text,
  ...(marks.length ? { marks: marks.map((type) => ({ type })) } : {}),
});
const doc: DocNode = {
  type: "doc",
  content: [
    {
      type: "paragraph",
      content: [t("A "), t("bold", "bold"), t(" claim & a <tag>"), { type: "footnote", attrs: { text: "See also" } }, t(".")],
    },
    { type: "heading", attrs: { level: 2 }, content: [t("Next")] },
    {
      type: "bulletList",
      content: [
        { type: "listItem", content: [{ type: "paragraph", content: [t("One")] }] },
        { type: "listItem", content: [{ type: "paragraph", content: [t("Two")] }] },
      ],
    },
    { type: "pullQuote", content: [t("Stop here")] },
    { type: "figure", attrs: { src: "/api/files/abc", alt: "A boat", size: "wide" }, content: [t("The harbor")] },
    {
      type: "sourceQuote",
      attrs: { source: "Room Tone", title: "Twenty-Two", url: "https://example.com/x" },
      content: [t("It was February.")],
    },
    {
      type: "paragraph",
      content: [{ type: "text", text: "Bad link", marks: [{ type: "link", attrs: { href: "javascript:alert(1)" } }] }],
    },
  ],
};
const piece = { title: "Title", dek: "Dek", doc };

describe("Markdown", () => {
  const md = toMarkdown(piece);
  it("writes headings, emphasis, lists and footnotes", () => {
    expect(md).toContain("# Title");
    expect(md).toContain("A **bold** claim & a \\<tag\\>[^1].");
    expect(md).toContain("## Next");
    expect(md).toContain("- One\n- Two");
    expect(md).toContain("[^1]: See also");
    expect(md).toContain("![A boat](/api/files/abc)\n*The harbor*");
  });
  it("leaves out unsafe links", () => expect(md).not.toContain("javascript:"));
  it("writes frontmatter only when asked", () => {
    expect(md.startsWith("# ")).toBe(true);
    expect(toMarkdown(piece, { frontmatter: true })).toMatch(/^---\ntitle: "Title"/);
  });
  it("reads what it writes", () => {
    const back = fromMarkdown(
      "Some *quiet* and **loud** words, [a link](https://example.com/).\n\n## Head\n\n- a\n- b\n\n1. c\n\n> q\n\n---\n",
    );
    expect(back.content?.map((n) => n.type)).toEqual([
      "paragraph",
      "heading",
      "bulletList",
      "orderedList",
      "blockquote",
      "horizontalRule",
    ]);
    expect(docText(back)).toContain("Some quiet and loud words, a link.");
  });
  it("refuses unsafe links when reading", () =>
    expect(JSON.stringify(fromMarkdown("[x](javascript:alert(1))"))).not.toContain("javascript"));
});

describe("HTML", () => {
  const html = toHtml(piece);
  it("escapes text", () => expect(html).toContain("claim &amp; a &lt;tag&gt;"));
  it("links footnotes both ways", () => {
    expect(html).toContain('href="#fn-1"');
    expect(html).toContain('href="#fnref-1"');
  });
  it("leaves out unsafe links", () => expect(html).not.toContain("javascript:"));
  it("credits sources", () => expect(html).toContain('<blockquote cite="https://example.com/x">'));
  it("closes what it opens", () => {
    for (const tag of ["p", "aside", "figure", "ul", "li", "blockquote", "section", "article"])
      expect(html.split(`<${tag}`).filter((s, i) => i > 0 && /^[\s>]/.test(s)).length).toBe(html.split(`</${tag}>`).length - 1);
  });
  it("puts styles inline for email", () => {
    const mail = toHtml(piece, { email: true });
    expect(mail).toContain('<p style="margin:0 0 18px">');
    expect(mail).not.toContain("class=");
  });
});

it("counts words without captions", () => expect(docWords(doc)).toBe(6 + 1 + 2 + 2 + 3 + 2));
