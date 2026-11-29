import { keyTerms } from "@/lib/terms";

/** Search and matching in memory. At a piece a week there's no need for an index. */

export interface Entry {
  kind: "piece" | "saved";
  ref: string;
  title: string;
  body: string;
}
export interface Hit {
  kind: "piece" | "saved";
  ref: string;
  snippet: string;
}

const words = (s: string): string[] => s.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? [];
/** Endings that don't change what a word is about, so "forgiving" finds "forgive". */
const stem = (w: string): string => (w.length > 4 ? w.replace(/(ingly|edly|ing|ies|ied|ed|es|ly|s|e)$/, "") : w);

/** Marks matches the way the search box expects: \x02 opens and \x03 closes. */
function snippet(body: string, terms: string[]): string {
  const starts = [...body.matchAll(/[\p{L}\p{N}]+/gu)];
  const hit = (w: string) => terms.some((t) => stem(w.toLowerCase()).startsWith(t));
  const at = Math.max(
    0,
    starts.findIndex((m) => hit(m[0])),
  );
  const from = starts[Math.max(0, at - 5)]?.index ?? 0;
  const last = starts[Math.min(starts.length - 1, at + 9)];
  const to = last ? last.index + last[0].length : body.length;
  const text = body.slice(from, to).replace(/\s+/g, " ");
  return `${from ? "…" : ""}${text.replace(/[\p{L}\p{N}]+/gu, (w) => (hit(w) ? `\x02${w}\x03` : w))}${to < body.length ? "…" : ""}`;
}

export function search(entries: Entry[], q: string, limit = 20): Hit[] {
  const typed = words(q);
  if (!typed.length) return [];
  // The last word may still be being typed, so it matches as a beginning.
  const terms = typed.map((w, i) => (i === typed.length - 1 ? stem(w).slice(0, Math.max(2, w.length)) : stem(w)));
  const scored: { e: Entry; score: number }[] = [];
  for (const e of entries) {
    const title = words(e.title).map(stem);
    const body = words(e.body).map(stem);
    const count = (list: string[], t: string, whole: boolean) =>
      list.reduce((n, w) => n + (whole ? +(w === t) : +w.startsWith(t)), 0);
    let score = 0;
    const every = terms.every((t, i) => {
      const whole = i < terms.length - 1;
      const n = count(title, t, whole) * 6 + count(body, t, whole) / (1 + Math.log1p(body.length / 200));
      score += n;
      return n > 0;
    });
    if (every) scored.push({ e, score });
  }
  return scored
    .sort((a, b) => b.score - a.score)
    .slice(0, limit)
    .map(({ e }) => ({ kind: e.kind, ref: e.ref, snippet: snippet(e.body, terms) }));
}

/** Saved items that share the most uncommon words with a passage. */
export function match(entries: Entry[], text: string, limit = 8): Hit[] {
  const terms = keyTerms(text).map(stem);
  if (!terms.length) return [];
  const sets = entries.map((e) => ({ e, title: new Set(words(e.title).map(stem)), body: new Set(words(e.body).map(stem)) }));
  const rare = new Map(
    terms.map((t) => {
      const n = sets.filter((s) => s.title.has(t) || s.body.has(t)).length;
      return [t, n ? Math.log(1 + sets.length / n) : 0];
    }),
  );
  return sets
    .map(({ e, title, body }) => ({
      e,
      score: terms.reduce((s, t) => s + rare.get(t)! * ((title.has(t) ? 3 : 0) + (body.has(t) ? 1 : 0)), 0),
    }))
    .filter((x) => x.score > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, limit)
    .map(({ e }) => ({ kind: e.kind, ref: e.ref, snippet: snippet(e.body, terms) }));
}
