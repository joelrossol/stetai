import type { Block } from "./model";

/**
 * A review points at paragraphs by number, but the piece keeps changing after it.
 * Each review remembers how every block began and ended, which is enough to follow them through edits.
 */

const EDGE = 48;
const SEP = "\u0001";

const keyOf = (b: Pick<Block, "type" | "text">): string => {
  const t = b.text.trim();
  return [b.type, t.slice(0, EDGE), t.slice(-EDGE), t.length].join(SEP);
};

export const snapshot = (blocks: Pick<Block, "type" | "text">[]): string[] => blocks.map(keyOf);

/** How sure we are that two blocks are the same one. Zero means not at all. */
function likeness(a: string, b: string): number {
  if (a === b) return a.includes(`${SEP}${SEP}`) ? 1 : 6;
  const [type, head, tail] = a.split(SEP);
  const [type2, head2, tail2] = b.split(SEP);
  if (type !== type2 || head.length < 8 || head2.length < 8) return 0;
  return (head === head2 ? 2 : 0) + (tail === tail2 ? 2 : 0);
}

/** For each block at the time of the review, its number now, or -1 if it's gone. */
export function follow(then: string[], blocks: Pick<Block, "type" | "text">[]): number[] {
  const now = snapshot(blocks);
  const n = then.length;
  const m = now.length;
  if (n === m && then.every((k, i) => k === now[i])) return then.map((_, i) => i);

  // The best way to line the two up without changing their order.
  const best = Array.from({ length: n + 1 }, () => new Float64Array(m + 1));
  for (let i = n - 1; i >= 0; i--)
    for (let j = m - 1; j >= 0; j--) {
      const s = likeness(then[i], now[j]);
      best[i][j] = Math.max(best[i + 1][j], best[i][j + 1], s ? s + best[i + 1][j + 1] : 0);
    }
  const map = new Array<number>(n).fill(-1);
  for (let i = 0, j = 0; i < n && j < m;) {
    const s = likeness(then[i], now[j]);
    if (s && best[i][j] === s + best[i + 1][j + 1]) map[i++] = j++;
    else if (best[i][j] === best[i + 1][j]) i++;
    else j++;
  }

  // A paragraph that was moved.
  const taken = new Set(map);
  map.forEach((to, i) => {
    if (to >= 0 || likeness(then[i], then[i]) < 6) return;
    const hits = now.flatMap((k, j) => (k === then[i] && !taken.has(j) ? [j] : []));
    if (hits.length !== 1) return;
    map[i] = hits[0];
    taken.add(hits[0]);
  });

  // A paragraph rewritten from start to finish, with its neighbors where they were.
  for (let i = 0; i < n; i++) {
    if (map[i] >= 0) continue;
    let end = i;
    while (end < n && map[end] < 0) end++;
    const from = i ? map[i - 1] + 1 : 0;
    const to = end < n ? map[end] : m;
    const type = (k: string) => k.split(SEP)[0];
    if (to - from === end - i)
      for (let k = 0; k < end - i; k++)
        if (!taken.has(from + k) && type(then[i + k]) === type(now[from + k])) {
          map[i + k] = from + k;
          taken.add(from + k);
        }
    i = end;
  }
  return map;
}

/** The same suggestions, pointing at where their paragraphs are now. */
export function placed<T extends { block: number; joinsTo: number | null }>(
  findings: T[],
  then: string[],
  blocks: Pick<Block, "type" | "text">[],
): T[] {
  if (!then.length || !findings.length) return findings;
  const map = follow(then, blocks);
  return findings.map((f) => ({
    ...f,
    block: map[f.block] ?? -1,
    joinsTo: f.joinsTo === null ? null : (map[f.joinsTo] ?? -1),
  }));
}
