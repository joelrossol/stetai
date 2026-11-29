import { getSchema } from "@tiptap/core";
import { EditorState } from "@tiptap/pm/state";
import { describe, expect, it } from "vitest";
import { extensions } from "@/components/editor/extensions";
import { applyFinding, liveBlocks, revertFinding } from "@/lib/doc/apply";
import { snapshot } from "@/lib/doc/follow";
import type { DocNode } from "@/lib/doc/model";
import type { Finding } from "@/lib/types";

const schema = getSchema(extensions(""));
const para = (...content: DocNode[]): DocNode => ({ type: "paragraph", content });
const t = (text: string, mark?: string): DocNode => ({ type: "text", text, ...(mark ? { marks: [{ type: mark }] } : {}) });
const start = (...content: DocNode[]) => EditorState.create({ schema, doc: schema.nodeFromJSON({ type: "doc", content }) });
const finding = (o: Partial<Finding>): Finding => ({
  id: "f",
  reviewId: "r",
  pieceId: "p",
  desk: "copy",
  category: "Mechanics and style",
  rating: "Needs work",
  label: "",
  why: "",
  tone: "style",
  block: 0,
  joinsTo: null,
  quote: "",
  action: "replace",
  text: "",
  alternatives: [],
  scale: null,
  savedId: null,
  state: "open",
  finalText: null,
  ord: 0,
  ...o,
});
const texts = (s: EditorState) => liveBlocks(s.doc).map((b) => b.text);

describe("making a change", () => {
  it("replaces only the words it names, and keeps the formatting around them", () => {
    let s = start(para(t("We "), t("recieved", "italic"), t(" it.")));
    const tr = s.tr;
    expect(applyFinding(tr, finding({ quote: "recieved", text: "received" }), "received")).toBe(true);
    s = s.apply(tr);
    expect(texts(s)).toEqual(["We received it."]);
    expect(s.doc.firstChild!.child(1).marks[0].type.name).toBe("italic");
  });
  it("leaves no double space when words are taken out", () => {
    for (const [quote, out] of [
      ["very", "It was late."],
      ["It", "was very late."],
    ] as const) {
      const s = start(para(t("It was very late.")));
      const tr = s.tr;
      applyFinding(tr, finding({ quote }), "");
      expect(texts(s.apply(tr))).toEqual([out]);
    }
  });
  it("changes a word everywhere except where it's locked", () => {
    const s = start(para(t("The Harbor Master spoke.")), para(t("Harbor Master", "locked"), t(" is what they call it.")));
    const tr = s.tr;
    applyFinding(tr, finding({ quote: "Harbor Master", action: "replace_all" }), "harbormaster");
    expect(texts(s.apply(tr))).toEqual(["The harbormaster spoke.", "Harbor Master is what they call it."]);
  });
  it("touches nothing when the words have changed", () => {
    const s = start(para(t("Something new.")));
    const tr = s.tr;
    expect(applyFinding(tr, finding({ quote: "something old" }), "x")).toBe(false);
    expect(tr.docChanged).toBe(false);
  });
  it("adds a sentence to the right paragraph after others were added above it", () => {
    const was = start(para(t("First paragraph, which opens the piece.")), para(t("Second paragraph, which follows it.")));
    const then = snapshot(liveBlocks(was.doc));
    const s = start(
      para(t("Brand new.")),
      para(t("Also new.")),
      para(t("First paragraph, which opens the piece.")),
      para(t("Second paragraph, which follows it.")),
    );
    const f = finding({ desk: "flow", block: 0, joinsTo: 1, action: "insert_before", text: "So." });
    const tr = s.tr;
    expect(applyFinding(tr, f, "So.", then)).toBe(true);
    expect(texts(s.apply(tr))[3]).toBe("So. Second paragraph, which follows it.");
  });
  it("doesn't add a sentence to a paragraph that's gone", () => {
    const was = start(para(t("First paragraph, which opens the piece.")), para(t("Second paragraph, which follows it.")));
    const then = snapshot(liveBlocks(was.doc));
    const s = start(para(t("First paragraph, which opens the piece.")));
    const tr = s.tr;
    expect(
      applyFinding(tr, finding({ desk: "flow", block: 0, joinsTo: 1, action: "insert_before", text: "So." }), "So.", then),
    ).toBe(false);
  });
  it("links words, and takes the link off again", () => {
    const s = start(para(t("A study found it.")));
    const f = finding({ quote: "A study", action: "link" });
    const tr = s.tr;
    applyFinding(tr, f, "", [], { url: "https://example.com", mark: schema.marks.link });
    expect(tr.doc.firstChild!.firstChild!.marks[0].attrs.href).toBe("https://example.com");
    expect(revertFinding(tr, f, [], schema.marks.link)).toBe(true);
    expect(tr.doc.firstChild!.firstChild!.marks).toHaveLength(0);
  });
});

describe("putting a change back", () => {
  it("restores the original words", () => {
    const s = start(para(t("We received it.")));
    const tr = s.tr;
    expect(revertFinding(tr, finding({ quote: "recieved", text: "received", finalText: "received", state: "accepted" }))).toBe(
      true,
    );
    expect(texts(s.apply(tr))).toEqual(["We recieved it."]);
  });
  it("refuses when the new words were edited since", () => {
    const s = start(para(t("We got it.")));
    expect(revertFinding(s.tr, finding({ quote: "recieved", finalText: "received", state: "accepted" }))).toBe(false);
  });
});
