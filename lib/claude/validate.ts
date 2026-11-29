import type { z } from "zod";
import { CATEGORIES, type Desk } from "@/lib/catalog";
import { findAll, findQuote, isLocked, type Anchor } from "@/lib/doc/anchor";
import type { Block } from "@/lib/doc/model";
import type { Finding } from "@/lib/types";
import type { reviewOut } from "./schemas";

export type CleanFinding = Omit<Finding, "id" | "reviewId" | "pieceId" | "state" | "finalText" | "ord">;

const MAX = 45;
const plain = (s: string) => s.replace(/\u0000/g, "").trim();

/**
 * Checks what Claude sent against the piece as it is now. A change is kept only if the words it would change
 * are really there, appear once, and aren't locked. Everything else is dropped and counted.
 */
export function checkFindings(
  desk: Desk,
  out: z.infer<typeof reviewOut>,
  blocks: Block[],
  savedIds: Set<string>,
): { kept: CleanFinding[]; dropped: number } {
  const names = CATEGORIES.filter((c) => c.desk === desk).map((c) => c.name);
  const kept: CleanFinding[] = [];
  const taken: Anchor[] = [];
  let dropped = 0;

  for (const f of out.findings) {
    const quote = plain(f.quote);
    const text = plain(f.text);
    let action = f.action;
    let savedId = f.saved_id;
    const join = desk === "flow" && f.joins_to !== null ? f.joins_to : null;
    const ok = ((): { block: number } | null => {
      if (kept.length >= MAX) return null;
      if (join !== null)
        return blocks[f.block]?.text.trim() && blocks[join]?.text.trim() && join > f.block ? { block: f.block } : null;
      if (action === "link" && (!savedId || !savedIds.has(savedId))) {
        action = "note";
        savedId = null;
      }
      if (action === "replace_all") {
        const hits = findAll(blocks, quote).filter((a) => !isLocked(blocks[a.block], a.from, a.to));
        return quote && hits.length && text !== quote ? { block: hits[0].block } : null;
      }
      if (action === "insert_before" || action === "insert_after")
        return text && blocks[f.block]?.text.trim() ? { block: f.block } : null;
      if (action === "note" && !quote) return blocks[f.block]?.text.trim() ? { block: f.block } : null;
      const a = findQuote(blocks, f.block, quote);
      if (!a) return null;
      if (action === "replace") {
        if (text === quote || isLocked(blocks[a.block], a.from, a.to)) return null;
        if (taken.some((t) => t.block === a.block && a.from < t.to && a.to > t.from)) return null;
        taken.push(a);
      }
      return { block: a.block };
    })();
    if (!ok) {
      dropped++;
      continue;
    }
    const scale =
      f.scale && f.scale.labels.length > 1 && f.scale.labels.length <= 7
        ? {
            labels: f.scale.labels.map((l) => l.slice(0, 40)),
            at: Math.max(0, Math.min(f.scale.labels.length - 1, Math.round(f.scale.at))),
          }
        : null;
    kept.push({
      desk,
      category: names.includes(f.category) ? f.category : names[0],
      rating: f.rating,
      label: plain(f.label).slice(0, 80) || "Note",
      why: plain(f.why).slice(0, 1200),
      tone: desk === "copy" ? f.tone : "note",
      block: ok.block,
      joinsTo: join,
      quote,
      action,
      text: text.slice(0, 4000),
      alternatives: f.alternatives
        .map((a) => ({ label: plain(a.label).slice(0, 30), text: plain(a.text).slice(0, 4000) }))
        .filter((a) => a.text && a.text !== text)
        .slice(0, 4),
      scale,
      savedId: action === "link" ? savedId : null,
    });
  }
  kept.sort((a, b) => a.block - b.block || (a.joinsTo ?? 0) - (b.joinsTo ?? 0));
  return { kept, dropped };
}

/** Finds the JSON in an answer that may have other words around it. */
export function parseLoose(s: string): unknown {
  const tries = [s, s.match(/```(?:json)?\s*([\s\S]*?)```/)?.[1], s.slice(s.indexOf("{"), s.lastIndexOf("}") + 1)];
  for (const t of tries) {
    if (!t) continue;
    try {
      return JSON.parse(t);
    } catch {
      // try the next way of finding it
    }
  }
  throw new Error("Claude’s answer wasn’t in the expected form.");
}
