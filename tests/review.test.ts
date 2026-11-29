import { describe, expect, it } from "vitest";
import { OUT } from "@/lib/claude/schemas";
import { checkFindings, parseLoose } from "@/lib/claude/validate";
import { findAll, findQuote, normalize } from "@/lib/doc/anchor";
import { blocksOf, countWords, type DocNode } from "@/lib/doc/model";
import sample from "@/lib/sample/sample.json";
import { CATEGORIES, type Desk } from "@/lib/catalog";

const p = (text: string, marks?: { type: string }[]): DocNode => ({
  type: "paragraph",
  content: [{ type: "text", text, ...(marks ? { marks } : {}) }],
});
const doc = (...content: DocNode[]): DocNode => ({ type: "doc", content });
const base = {
  category: "Mechanics and style",
  rating: "Needs work" as const,
  tone: "style" as const,
  label: "Wordy",
  why: "",
  joins_to: null,
  alternatives: [],
  scale: null,
  saved_id: null,
};

const sampleDoc = doc(
  ...sample.pieces[0].blocks.map((b) =>
    b.t === "h2" ? { type: "heading", attrs: { level: 2 }, content: [{ type: "text", text: b.x }] } : p(b.x.replace(/\*/g, "")),
  ),
);

describe("finding quotations", () => {
  const blocks = blocksOf(doc(p("The cat sat. The cat ran."), p("A dog’s life — “truly a very long quotation” it was.")));
  it("needs the quotation to be unique in its block", () => {
    expect(findQuote(blocks, 0, "The cat")).toBeNull();
    expect(findQuote(blocks, 0, "cat ran")).toEqual({ block: 0, from: 17, to: 24 });
  });
  it("matches straight quotes and dashes to curly ones without moving positions", () => {
    expect(normalize("a’b—c").length).toBe(5);
    expect(findQuote(blocks, 1, "dog's life - ")?.from).toBe(2);
  });
  it("finds a passage that moved to another block, if it’s still the only one", () => {
    expect(findQuote(blocks, 0, "dog’s life")?.block).toBe(1);
    expect(findQuote(blocks, 9, "cat ran")?.block).toBe(0);
  });
  it("counts every place for changes made throughout", () => expect(findAll(blocks, "The cat")).toHaveLength(2));
});

describe("checking what Claude sends", () => {
  const blocks = blocksOf(
    doc(
      p("This is very good."),
      p("She said “I will not be moved today” and left."),
      p("Locked words here.", [{ type: "locked" }]),
    ),
  );
  const check = (f: object) =>
    checkFindings(
      "copy",
      OUT.review.parse({ summary: "", findings: [{ ...base, block: 0, quote: "", action: "note", text: "", ...f }] }),
      blocks,
      new Set(),
    );
  it("keeps a change whose words are really there", () =>
    expect(check({ quote: "very good", action: "replace", text: "good" }).kept).toHaveLength(1));
  it("drops a change whose words aren’t there", () =>
    expect(check({ quote: "extremely good", action: "replace", text: "good" })).toEqual({ kept: [], dropped: 1 }));
  it("never changes a direct quotation", () =>
    expect(check({ block: 1, quote: "not be moved", action: "replace", text: "stay" }).kept).toHaveLength(0));
  it("never changes locked text", () =>
    expect(check({ block: 2, quote: "Locked words", action: "replace", text: "Other words" }).kept).toHaveLength(0));
  it("allows a note on a quotation", () =>
    expect(check({ block: 1, quote: "not be moved", action: "note" }).kept).toHaveLength(1));
  it("drops the second of two changes that overlap", () => {
    const out = OUT.review.parse({
      summary: "",
      findings: [
        { ...base, block: 0, quote: "very good", action: "replace", text: "good" },
        { ...base, block: 0, quote: "good.", action: "replace", text: "fine." },
      ],
    });
    expect(checkFindings("copy", out, blocks, new Set())).toMatchObject({ dropped: 1 });
  });
  it("turns a link to an unknown item into a note", () =>
    expect(check({ quote: "very good", action: "link", saved_id: "nope" }).kept[0]).toMatchObject({
      action: "note",
      savedId: null,
    }));
});

describe("sample content", () => {
  const blocks = blocksOf(sampleDoc);
  for (const [desk, r] of Object.entries(sample.reviews))
    it(`keeps every ${desk} finding`, () => {
      const out = OUT.review.parse(r);
      const ids = new Set(out.findings.flatMap((f) => (f.saved_id ? [f.saved_id] : [])));
      expect(checkFindings(desk as Desk, out, blocks, ids).dropped).toBe(0);
    });
  it("rates all 18 categories once", () => {
    const names = OUT.report.parse(sample.report).ratings.map((r) => r.category);
    expect([...names].sort()).toEqual(CATEGORIES.map((c) => c.name).sort());
  });
});

describe("small helpers", () => {
  it("counts words", () => expect(countWords("  one two\nthree ")).toBe(3));
  it("finds JSON inside other words", () => expect(parseLoose('Here you go:\n```json\n{"a": 1}\n```')).toEqual({ a: 1 }));
});
