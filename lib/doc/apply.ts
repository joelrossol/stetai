import type { Node as PMNode, MarkType } from "@tiptap/pm/model";
import type { Transaction } from "@tiptap/pm/state";
import { findAll, findQuote, isLocked, type Anchor } from "./anchor";
import { placed } from "./follow";
import { blocksOf, type Block, type DocNode } from "./model";
import type { Finding } from "@/lib/types";

/** Connects the numbered blocks that reviews use to positions in the live document. */

export interface LiveBlock extends Block {
  /** Position just inside the block. */
  start: number;
  end: number;
  node: PMNode;
}

const TEXT_BLOCKS = new Set(["paragraph", "heading", "pullQuote", "sourceQuote", "figure"]);

export function liveBlocks(doc: PMNode): LiveBlock[] {
  const plain = blocksOf(doc.toJSON() as DocNode);
  const out: LiveBlock[] = [];
  doc.descendants((node, pos) => {
    if (!TEXT_BLOCKS.has(node.type.name)) return true;
    out.push({ ...plain[out.length], start: pos + 1, end: pos + 1 + node.content.size, node });
    return false;
  });
  return out;
}

/** Characters are counted without footnote markers, which take up a position but no text. */
export function positionAt(b: LiveBlock, offset: number, side: "start" | "end"): number {
  let seen = 0;
  let found = b.start + b.node.content.size;
  let done = false;
  b.node.forEach((child, childPos) => {
    if (done) return;
    const len = child.isText ? child.text!.length : child.type.name === "hardBreak" ? 1 : 0;
    const within = side === "start" ? offset < seen + len : offset <= seen + len;
    if (len && within) {
      found = b.start + childPos + (offset - seen);
      done = true;
    }
    seen += len;
  });
  if (!done && offset === 0) return b.start;
  return found;
}

export interface Range {
  from: number;
  to: number;
}

const toRange = (blocks: LiveBlock[], a: Anchor): Range => ({
  from: positionAt(blocks[a.block], a.from, "start"),
  to: positionAt(blocks[a.block], a.to, "end"),
});

/** Where a suggestion sits now, or null if its words have changed since the review. */
export function rangeOf(blocks: LiveBlock[], f: Pick<Finding, "block" | "quote">): Range | null {
  if (!f.quote) {
    const b = blocks[f.block];
    return b ? { from: b.start, to: b.end } : null;
  }
  const a = findQuote(blocks, f.block, f.quote);
  return a ? toRange(blocks, a) : null;
}

export function rangesOf(blocks: LiveBlock[], f: Pick<Finding, "block" | "quote" | "action">): Range[] {
  if (f.action !== "replace_all") {
    const r = rangeOf(blocks, f);
    return r ? [r] : [];
  }
  return findAll(blocks, f.quote)
    .filter((a) => !isLocked(blocks[a.block], a.from, a.to))
    .map((a) => toRange(blocks, a));
}

/** The block a suggested sentence would be added to. */
export function insertBlock(blocks: LiveBlock[], f: Finding): LiveBlock | null {
  if (f.joinsTo !== null) return blocks[f.action === "insert_before" ? f.joinsTo : f.block] ?? null;
  if (f.quote) {
    const a = findQuote(blocks, f.block, f.quote);
    return a ? blocks[a.block] : null;
  }
  return blocks[f.block] ?? null;
}

export const isChange = (f: Finding): boolean => f.action !== "note";

/** Makes the change. Returns false, touching nothing, if it no longer fits. "then" is the review's record of its blocks. */
export function applyFinding(
  tr: Transaction,
  found: Finding,
  text: string,
  then: string[] = [],
  linkTo?: { url: string; mark: MarkType },
): boolean {
  const blocks = liveBlocks(tr.doc);
  const [f] = placed([found], then, blocks);
  if (f.action === "insert_before" || f.action === "insert_after") {
    const b = insertBlock(blocks, f);
    if (!b || !text) return false;
    if (f.action === "insert_before") tr.insertText(`${text} `, b.start);
    else tr.insertText(`${b.text && !/\s$/.test(b.text) ? " " : ""}${text}`, b.end);
    return true;
  }
  if (f.action === "link") {
    const r = rangeOf(blocks, f);
    if (!r || !linkTo) return false;
    tr.addMark(r.from, r.to, linkTo.mark.create({ href: linkTo.url }));
    return true;
  }
  if (f.action !== "replace" && f.action !== "replace_all") return true;
  const ranges = rangesOf(blocks, f);
  if (!ranges.length) return false;
  for (const r of ranges.reverse()) {
    if (text) tr.insertText(text, r.from, r.to);
    else {
      // Taking words out shouldn't leave two spaces, or a space at the start.
      const before = tr.doc.textBetween(Math.max(0, r.from - 1), r.from, "\n");
      const after = tr.doc.textBetween(r.to, Math.min(tr.doc.content.size, r.to + 1), "\n");
      const eatAfter = after === " " && (before === " " || before === "" || before === "\n");
      const eatBefore = !eatAfter && before === " " && after === "";
      tr.delete(r.from - (eatBefore ? 1 : 0), r.to + (eatAfter ? 1 : 0));
    }
  }
  return true;
}

/** Puts the original words back. Returns false if the accepted words have been edited since. */
export function revertFinding(tr: Transaction, found: Finding, then: string[] = [], linkMark?: MarkType): boolean {
  const blocks = liveBlocks(tr.doc);
  const [f] = placed([found], then, blocks);
  const text = f.finalText ?? f.text;
  if (f.action === "link") {
    const r = rangeOf(blocks, f);
    if (!r || !linkMark) return false;
    tr.removeMark(r.from, r.to, linkMark);
    return true;
  }
  if (f.action === "insert_before" || f.action === "insert_after") {
    const at = f.joinsTo !== null ? (f.action === "insert_before" ? f.joinsTo : f.block) : f.block;
    const a = findQuote(blocks, at, text);
    if (!a) return false;
    const r = toRange(blocks, a);
    if (f.action === "insert_before") tr.delete(r.from, Math.min(blocks[a.block].end, r.to + 1));
    else tr.delete(Math.max(blocks[a.block].start, r.from - 1), r.to);
    return true;
  }
  if (f.action === "note") return true;
  // A change made throughout can't be told apart from words that were already right, so only Undo reverses it.
  if (!text || f.action === "replace_all") return false;
  const a = findQuote(blocks, f.block, text);
  if (!a) return false;
  const r = toRange(blocks, a);
  tr.insertText(f.quote, r.from, r.to);
  return true;
}
