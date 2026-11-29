import "server-only";
import type { Desk, Rating } from "@/lib/catalog";
import type { CleanFinding } from "@/lib/claude/validate";
import type { Alternative, Finding, FindingState, Review, ReportRating } from "@/lib/types";
import { all, batch, newId, now, one, run, type Row } from "./db";
import { HttpError } from "./http";

const str = (v: unknown) => String(v ?? "");
const parse = <T>(v: unknown, fallback: T): T => (v ? (JSON.parse(str(v)) as T) : fallback);

const toReview = (r: Row): Review => ({
  id: str(r.id),
  pieceId: str(r.piece_id),
  kind: str(r.kind) as Review["kind"],
  blocks: parse<string[]>(r.blocks, []),
  headline: str(r.headline),
  summary: str(r.summary),
  ratings: parse<ReportRating[]>(r.ratings, []),
  letter: parse<Review["letter"]>(r.letter, null),
  dropped: Number(r.dropped),
  createdAt: str(r.created_at),
});

const toFinding = (r: Row): Finding => ({
  id: str(r.id),
  reviewId: str(r.review_id),
  pieceId: str(r.piece_id),
  desk: str(r.desk) as Desk,
  category: str(r.category),
  rating: str(r.rating) as Rating,
  label: str(r.label),
  why: str(r.why),
  tone: str(r.tone) as Finding["tone"],
  block: Number(r.block),
  joinsTo: r.joins_to === null ? null : Number(r.joins_to),
  quote: str(r.quote),
  action: str(r.action) as Finding["action"],
  text: str(r.text),
  alternatives: parse<Alternative[]>(r.alternatives, []),
  scale: parse<Finding["scale"]>(r.scale, null),
  savedId: r.saved_id ? str(r.saved_id) : null,
  state: str(r.state) as FindingState,
  finalText: r.final_text === null ? null : str(r.final_text),
  ord: Number(r.ord),
});

/** The newest review of each kind, with its findings. */
export async function latestReviews(pieceId: string): Promise<{ reviews: Review[]; findings: Finding[] }> {
  const rows = await all(
    `SELECT r.* FROM reviews r WHERE r.piece_id = ? AND r.created_at = (SELECT MAX(x.created_at) FROM reviews x WHERE x.piece_id = r.piece_id AND x.kind = r.kind)`,
    [pieceId],
  );
  const reviews = rows.map(toReview);
  if (!reviews.length) return { reviews, findings: [] };
  const found = await all(
    `SELECT * FROM findings WHERE review_id IN (${reviews.map(() => "?").join(", ")}) ORDER BY desk, ord`,
    reviews.map((r) => r.id),
  );
  return { reviews, findings: found.map(toFinding) };
}

interface NewReview {
  kind: Review["kind"];
  blocks?: string[];
  headline?: string;
  summary?: string;
  ratings?: ReportRating[];
  letter?: Review["letter"];
  dropped?: number;
}

export async function addReview(pieceId: string, r: NewReview, findings: CleanFinding[] = []): Promise<string> {
  const id = newId();
  await batch([
    {
      sql: "INSERT INTO reviews (id, piece_id, kind, blocks, headline, summary, ratings, letter, dropped, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
      args: [
        id,
        pieceId,
        r.kind,
        JSON.stringify(r.blocks ?? []),
        r.headline ?? "",
        r.summary ?? "",
        JSON.stringify(r.ratings ?? []),
        r.letter ? JSON.stringify(r.letter) : null,
        r.dropped ?? 0,
        now(),
      ],
    },
    ...findings.map((f, i) => ({
      sql: `INSERT INTO findings (id, review_id, piece_id, desk, category, rating, label, why, tone, block, joins_to, quote, action, text, alternatives, scale, saved_id, ord) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      args: [
        newId(),
        id,
        pieceId,
        f.desk,
        f.category,
        f.rating,
        f.label,
        f.why,
        f.tone,
        f.block,
        f.joinsTo,
        f.quote,
        f.action,
        f.text,
        JSON.stringify(f.alternatives),
        f.scale ? JSON.stringify(f.scale) : null,
        f.savedId,
        i,
      ],
    })),
  ]);
  return id;
}

/** The blocks a suggestion's review was written against. */
export async function reviewBlocks(reviewId: string): Promise<string[]> {
  const r = await one("SELECT blocks FROM reviews WHERE id = ?", [reviewId]);
  return parse<string[]>(r?.blocks, []);
}

export async function getFinding(id: string): Promise<Finding> {
  const r = await one("SELECT * FROM findings WHERE id = ?", [id]);
  if (!r) throw new HttpError(404, "That suggestion doesn’t exist.");
  return toFinding(r);
}

export async function decideFinding(id: string, state: FindingState, finalText: string | null): Promise<Finding> {
  const n = await run("UPDATE findings SET state = ?, final_text = ?, decided_at = ? WHERE id = ?", [
    state,
    finalText,
    state === "open" ? null : now(),
    id,
  ]);
  if (!n) throw new HttpError(404, "That suggestion doesn’t exist.");
  return getFinding(id);
}

export async function addAlternative(id: string, alt: Alternative): Promise<Finding> {
  const f = await getFinding(id);
  await run("UPDATE findings SET alternatives = ? WHERE id = ?", [JSON.stringify([...f.alternatives, alt].slice(-8)), id]);
  return getFinding(id);
}
