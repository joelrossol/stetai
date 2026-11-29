import { describe, expect, it } from "vitest";
import { follow, placed, snapshot } from "@/lib/doc/follow";

const p = (text: string) => ({ type: "paragraph", text });
const h = (text: string) => ({ type: "heading", text });
const A = p("The harbor freezes in the second hour, and nobody on the show mentions it again.");
const B = p("Older television understood this out of necessity, because it had twenty-two hours to fill.");
const C = p("What it wants from us instead is forgiveness, and it wants that forgiveness for free.");
const H = h("The forgiveness problem");
const then = snapshot([A, H, B, C]);

describe("following paragraphs", () => {
  it("stays put when nothing changes", () => expect(follow(then, [A, H, B, C])).toEqual([0, 1, 2, 3]));
  it("follows text added above", () => expect(follow(then, [p("A new opening."), A, h("New"), H, B, C])).toEqual([1, 3, 4, 5]));
  it("follows text taken out", () => expect(follow(then, [H, B, C])).toEqual([-1, 0, 1, 2]));
  it("knows an edited paragraph by how it begins or ends", () => {
    expect(follow(then, [p(`That is the problem. ${A.text}`), H, p("New"), p(`${B.text} And more.`), C])).toEqual([0, 1, 3, 4]);
  });
  it("follows a rewritten paragraph between neighbors that didn't change", () =>
    expect(follow(then, [A, H, p("Something else entirely."), C])).toEqual([0, 1, 2, 3]));
  it("doesn't guess when a paragraph was replaced by two", () =>
    expect(follow(then, [A, H, p("One."), p("Two."), C])).toEqual([0, 1, -1, 4]));
  it("follows a paragraph that was moved", () => expect(follow(then, [C, A, H, B])).toEqual([1, 2, 3, 0]));
  it("handles empty lines", () => {
    const was = snapshot([A, p(""), p(""), B]);
    expect(follow(was, [A, p(""), B])[3]).toBe(2);
  });
  it("moves suggestions with their paragraphs", () => {
    const [f] = placed([{ block: 2, joinsTo: 3 as number | null }], then, [p("New."), A, H, B, p("Also new."), C]);
    expect(f).toEqual({ block: 3, joinsTo: 5 });
    expect(placed([{ block: 0, joinsTo: null }], then, [H, B, C])[0]).toEqual({ block: -1, joinsTo: null });
  });
  it("leaves older reviews without a record alone", () =>
    expect(placed([{ block: 2, joinsTo: null }], [], [A])[0]).toEqual({ block: 2, joinsTo: null }));
});
