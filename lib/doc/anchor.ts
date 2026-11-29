import type { Block } from "./model";

/** Where a quotation sits: which block, and the characters inside it. */
export interface Anchor {
  block: number;
  from: number;
  to: number;
}

/** Swaps look-alike characters one for one, so positions stay the same. */
export function normalize(s: string): string {
  return s
    .replace(/[‘’‚′]/g, "'")
    .replace(/[“”„″]/g, '"')
    .replace(/[‐-―]/g, "-")
    .replace(/[   \n\t]/g, " ");
}

function occurrences(text: string, quote: string): number[] {
  const out: number[] = [];
  if (!quote) return out;
  for (let i = text.indexOf(quote); i >= 0; i = text.indexOf(quote, i + 1)) out.push(i);
  return out;
}

/**
 * Finds a quotation. It must be the only match in the block Claude named, or failing that,
 * the only match in the whole piece. Anything ambiguous is treated as not found.
 */
export function findQuote(blocks: Block[], block: number, quote: string): Anchor | null {
  const q = normalize(quote.trim());
  if (!q) return null;
  const at = (b: Block) => occurrences(normalize(b.text), q);
  const named = blocks[block];
  if (named) {
    const hits = at(named);
    if (hits.length === 1) return { block, from: hits[0], to: hits[0] + q.length };
    if (hits.length > 1) return null;
  }
  const all = blocks.flatMap((b) => at(b).map((i) => ({ block: b.index, from: i, to: i + q.length })));
  return all.length === 1 ? all[0] : null;
}

/** Every place a quotation appears, for changes that fix the same thing throughout. */
export function findAll(blocks: Block[], quote: string): Anchor[] {
  const q = normalize(quote.trim());
  return blocks.flatMap((b) => occurrences(normalize(b.text), q).map((i) => ({ block: b.index, from: i, to: i + q.length })));
}

export const isLocked = (b: Block, from: number, to: number): boolean => b.locked.some(([s, e]) => from < e && to > s);
