import type { Desk, PieceType, SavedKind, Status } from "@/lib/catalog";
import { OUT } from "@/lib/claude/schemas";
import { checkFindings } from "@/lib/claude/validate";
import { snapshot } from "@/lib/doc/follow";
import { blocksOf } from "@/lib/doc/model";
import { sampleDoc } from "@/lib/sample/doc";
import sample from "@/lib/sample/sample.json";
import { MemoryStore } from "./store";
import { newId, now, Studio } from "./studio";
import type { Piece } from "@/lib/types";

/**
 * A made-up studio to explore, the same one in the installed app and on the web. It lives only in this window's
 * memory and never touches real storage, so there is nothing to clean up and it can't turn up later among your own work.
 * Every show, book, outlet and person in it is invented.
 */
export async function demoStudio(): Promise<{ studio: Studio; ids: Set<string> }> {
  const store = new MemoryStore();
  const folders = new Map(sample.folders.map((f) => [f.key, newId()]));
  await store.set("studio/organize", {
    id: "organize",
    labels: [],
    folders: sample.folders.map((f) => ({
      id: folders.get(f.key)!,
      name: f.name,
      parentId: f.parent ? folders.get(f.parent)! : null,
    })),
  });
  const studio = new Studio(store, true);
  await studio.load();

  // The samples' dates are moved so the newest was edited today.
  const newest = Math.max(...sample.pieces.map((p) => Date.parse(`${p.edited}T16:00:00Z`)));
  const shift = Date.now() - newest;
  const day = (d: string | null) => d && new Date(Date.parse(`${d}T16:00:00Z`) + shift).toISOString();

  const pieces = new Map<string, string>();
  for (const p of sample.pieces) {
    const made = await studio.createPiece({
      title: p.title,
      type: p.type as PieceType,
      status: p.status as Status,
      folderId: folders.get(p.folder) ?? null,
      labels: p.labels,
      dek: p.dek,
      work: p.work,
      due: day(p.due)?.slice(0, 10) ?? null,
      publishedAt: day(p.published)?.slice(0, 10) ?? null,
      createdAt: day(p.created)!,
      updatedAt: day(p.edited)!,
      doc: sampleDoc(p.blocks),
    });
    pieces.set(p.key, made.id);
  }

  const saved = new Map<string, string>();
  for (const s of [...sample.saved].reverse()) {
    const made = await studio.saveItem({ ...s, kind: s.kind as SavedKind });
    saved.set(s.key, made.saved.id);
    for (const u of s.used) await studio.markUsed(made.saved.id, pieces.get(u)!);
  }

  const first = pieces.get("p1")!;
  const blocks = blocksOf((await studio.getPiece(first)).doc);
  for (const [desk, r] of Object.entries(sample.reviews)) {
    const out = OUT.review.parse({
      ...r,
      findings: r.findings.map((f) => ({ ...f, saved_id: f.saved_id ? (saved.get(f.saved_id) ?? null) : null })),
    });
    const { kept, dropped } = checkFindings(desk as Desk, out, blocks, new Set(saved.values()));
    await studio.addReview(first, { kind: desk as Desk, blocks: snapshot(blocks), summary: r.summary, dropped }, kept);
  }
  await studio.addReview(first, { kind: "report", ...OUT.report.parse(sample.report) });
  await studio.addReview(first, { kind: "letter", blocks: snapshot(blocks), letter: OUT.letter.parse(sample.letter) });
  await studio.keepResearch({
    id: newId(),
    jobId: newId(),
    question: sample.research.question,
    createdAt: now(),
    error: null,
    ...OUT.research.parse({ brief: sample.research.brief, sources: sample.research.sources }),
  } as never);
  return { studio, ids: new Set([...pieces.values(), ...saved.values()]) };
}

const mine = (from: Studio, sampleIds: Set<string>) => from.listPieces().filter((p) => !sampleIds.has(p.id) && !p.deletedAt);
export const ownPieces = (from: Studio, sampleIds: Set<string>): string[] =>
  mine(from, sampleIds).map((p) => p.title || "Untitled");

/**
 * Copies what someone wrote for themselves in the demo into their real studio. The samples stay behind.
 * "done" remembers what has gone across, so trying again after a failure copies nothing twice.
 */
export async function bring(
  from: Studio,
  keep: (p: Omit<Piece, "folderId" | "labels">) => Promise<unknown>,
  sampleIds: Set<string>,
  done: Set<string>,
): Promise<void> {
  for (const m of mine(from, sampleIds)) {
    if (done.has(m.id)) continue;
    const { folderId, labels, ...p } = await from.getPiece(m.id);
    void [folderId, labels];
    await keep(p);
    done.add(m.id);
  }
}
