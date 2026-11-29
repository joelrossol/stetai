import "server-only";
import type { InStatement } from "@libsql/client";
import { all } from "./db";

export type SearchKind = "piece" | "saved";

export function indexStatements(kind: SearchKind, ref: string, title: string, body: string): InStatement[] {
  return [
    { sql: "DELETE FROM search WHERE kind = ? AND ref = ?", args: [kind, ref] },
    { sql: "INSERT INTO search (kind, ref, title, body) VALUES (?, ?, ?, ?)", args: [kind, ref, title, body.slice(0, 400_000)] },
  ];
}

/** Turns what someone typed into a safe full-text query: every word must appear, the last one as a prefix. */
export function ftsQuery(q: string): string {
  const words = q.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? [];
  return words.map((w, i) => (i === words.length - 1 ? `"${w}"*` : `"${w}"`)).join(" ");
}

export interface Hit {
  kind: SearchKind;
  ref: string;
  snippet: string;
}

export async function searchAll(q: string, kind?: SearchKind, limit = 12): Promise<Hit[]> {
  const match = ftsQuery(q);
  if (!match) return [];
  const rows = await all(
    `SELECT kind, ref, snippet(search, 3, char(2), char(3), '…', 14) AS snip FROM search WHERE search MATCH ? ${kind ? "AND kind = ?" : ""} ORDER BY bm25(search, 0, 0, 6, 1) LIMIT ?`,
    kind ? [match, kind, limit] : [match, limit],
  );
  return rows.map((r) => ({ kind: String(r.kind) as SearchKind, ref: String(r.ref), snippet: String(r.snip) }));
}

const STOP = new Set(
  "a an and are as at be been but by can could did do does for from had has have he her his how i if in into is it its just like more most no not of on one only or our out over she so some such than that the their them then there these they this those to too up us very was we were what when where which who why will with would you your about after again all also any because before being between both down each few here him me my never now off once other own same should since still through under until while without within upon though although every even much many may might must shall away back around across along among else ever get got make made thing things way per via".split(
    " ",
  ),
);

/** The words that carry a sentence's meaning, for matching it against the saved library. */
export function keyTerms(text: string, max = 14): string[] {
  const counts = new Map<string, number>();
  for (const w of text.toLowerCase().match(/[\p{L}][\p{L}'’-]{2,}/gu) ?? []) {
    const k = w.replace(/['’]s?$/, "");
    if (k.length > 2 && !STOP.has(k)) counts.set(k, (counts.get(k) ?? 0) + 1);
  }
  return [...counts.entries()]
    .sort((a, b) => b[1] - a[1] || b[0].length - a[0].length)
    .slice(0, max)
    .map(([w]) => w);
}

/** Saved items that share the most uncommon words with a passage. Needs no AI. */
export async function matchSaved(text: string, limit = 6): Promise<Hit[]> {
  const terms = keyTerms(text);
  if (!terms.length) return [];
  const match = terms.map((t) => `"${t.replace(/"/g, "")}"`).join(" OR ");
  const rows = await all(
    `SELECT kind, ref, snippet(search, 3, char(2), char(3), '…', 18) AS snip FROM search WHERE search MATCH ? AND kind = 'saved' ORDER BY bm25(search, 0, 0, 4, 1) LIMIT ?`,
    [match, limit],
  );
  return rows.map((r) => ({ kind: "saved", ref: String(r.ref), snippet: String(r.snip) }));
}
