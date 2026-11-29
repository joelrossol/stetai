import "server-only";
import type { PieceType, SavedKind, Status, Desk } from "@/lib/catalog";
import { OUT } from "@/lib/claude/schemas";
import { checkFindings } from "@/lib/claude/validate";
import { snapshot } from "@/lib/doc/follow";
import { blocksOf, docText, docWords, excerptOf, type DocNode } from "@/lib/doc/model";
import sample from "@/lib/sample/sample.json";
import { all, batch, newId, now, one, run } from "./db";
import { HttpError } from "./http";
import { deleteResearch } from "./jobs";
import { deleteFolder, deleteLabel, ensureLabels, listLabels } from "./organize";
import { destroyPiece, getPiece, listPieces, updatePiece } from "./pieces";
import { addReview } from "./reviews";
import { deleteSaved, listSaved, markUsed, saveItem } from "./saved";
import { indexStatements } from "./search";

/** Sample text marks italics with *asterisks*. */
function inline(x: string): DocNode[] {
  return x
    .split(/(\*[^*]+\*)/)
    .filter(Boolean)
    .map((t) =>
      t.startsWith("*") ? { type: "text", text: t.slice(1, -1), marks: [{ type: "italic" }] } : { type: "text", text: t },
    );
}

/** Samples all carry this time, so one that has been worked on can be told apart. */
const SAMPLE_TIME = "T16:00:00.000Z";

/** Every show, book, outlet and person in the samples is invented. */
export async function addSamples(): Promise<{ pieces: number; saved: number }> {
  if (await one("SELECT id FROM pieces WHERE deleted_at IS NULL LIMIT 1"))
    throw new HttpError(409, "Samples can only be added to an empty studio.");

  const folderIds = new Map<string, string>();
  for (const [i, f] of sample.folders.entries()) {
    const id = newId();
    folderIds.set(f.key, id);
    await run("INSERT INTO folders (id, name, parent_id, position) VALUES (?, ?, ?, ?)", [
      id,
      f.name,
      f.parent ? folderIds.get(f.parent)! : null,
      i,
    ]);
  }

  const pieceIds = new Map<string, string>();
  for (const p of sample.pieces) {
    const id = newId();
    pieceIds.set(p.key, id);
    const doc: DocNode = {
      type: "doc",
      content: p.blocks.length
        ? p.blocks.map((b) =>
            b.t === "h2"
              ? { type: "heading", attrs: { level: 2 }, content: inline(b.x) }
              : { type: "paragraph", content: inline(b.x) },
          )
        : [{ type: "paragraph" }],
    };
    const at = (d: string) => d + SAMPLE_TIME;
    await batch([
      {
        sql: `INSERT INTO pieces (id, title, type, status, folder_id, dek, work, doc, excerpt, words, due, published_at, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        args: [
          id,
          p.title,
          p.type as PieceType,
          p.status as Status,
          folderIds.get(p.folder) ?? null,
          p.dek,
          p.work,
          JSON.stringify(doc),
          excerptOf(doc),
          docWords(doc),
          p.due,
          p.published,
          at(p.created),
          at(p.edited),
        ],
      },
      ...indexStatements("piece", id, p.title, docText(doc)),
    ]);
    const labels = await ensureLabels(p.labels);
    await batch(labels.map((l) => ({ sql: "INSERT INTO piece_labels (piece_id, label_id) VALUES (?, ?)", args: [id, l.id] })));
  }

  const savedIds = new Map<string, string>();
  for (const s of [...sample.saved].reverse()) {
    const { saved } = await saveItem({
      kind: s.kind as SavedKind,
      title: s.title,
      source: s.source,
      length: s.length,
      url: s.url,
      labels: s.labels,
      text: s.text,
      highlights: s.highlights,
    });
    savedIds.set(s.key, saved.id);
    for (const u of s.used) await markUsed(saved.id, pieceIds.get(u)!);
  }

  const first = pieceIds.get("p1")!;
  const blocks = blocksOf((await getPiece(first)).doc);
  for (const [desk, r] of Object.entries(sample.reviews)) {
    const out = OUT.review.parse({
      ...r,
      findings: r.findings.map((f) => ({ ...f, saved_id: f.saved_id ? (savedIds.get(f.saved_id) ?? null) : null })),
    });
    const { kept, dropped } = checkFindings(desk as Desk, out, blocks, new Set(savedIds.values()));
    await addReview(first, { kind: desk as Desk, blocks: snapshot(blocks), summary: r.summary, dropped }, kept);
  }
  await addReview(first, { kind: "report", ...OUT.report.parse(sample.report) });
  await addReview(first, { kind: "letter", blocks: snapshot(blocks), letter: OUT.letter.parse(sample.letter) });

  const jobId = newId();
  await run(
    "INSERT INTO jobs (id, kind, input, status, runner, output, created_at, updated_at) VALUES (?, 'research', ?, 'done', 'sample', '{}', ?, ?)",
    [jobId, JSON.stringify({ kind: "research", question: sample.research.question }), now(), now()],
  );
  const researchId = newId();
  await run("INSERT INTO research (id, question, job_id, brief, sources, created_at) VALUES (?, ?, ?, ?, ?, ?)", [
    researchId,
    sample.research.question,
    jobId,
    JSON.stringify(sample.research.brief),
    JSON.stringify(sample.research.sources),
    now(),
  ]);
  const added: Added = {
    pieces: [...pieceIds.values()],
    saved: [...savedIds.values()],
    folders: [...folderIds.values()],
    labels: (await listLabels()).map((l) => l.id),
    research: researchId,
  };
  await run("INSERT INTO settings (key, value) VALUES ('samples', ?) ON CONFLICT (key) DO UPDATE SET value = excluded.value", [
    JSON.stringify(added),
  ]);
  return { pieces: pieceIds.size, saved: savedIds.size };
}

interface Added {
  pieces: string[];
  saved: string[];
  folders: string[];
  labels: string[];
  research: string;
}

export const hasSamples = async (): Promise<boolean> => Boolean(await one("SELECT key FROM settings WHERE key = 'samples'"));

/** Takes the samples out again. Sample pieces that were worked on go to the Trash instead, in case there's something to keep. */
export async function removeSamples(): Promise<{ trashed: number }> {
  const row = await one("SELECT value FROM settings WHERE key = 'samples'");
  if (!row) throw new HttpError(404, "There are no samples to remove.");
  const added = JSON.parse(String(row.value)) as Added;

  let trashed = 0;
  for (const p of (await listPieces()).filter((x) => added.pieces.includes(x.id))) {
    if (p.deletedAt) continue;
    const changed = !p.updatedAt.endsWith(SAMPLE_TIME);
    await updatePiece(p.id, { deleted: true });
    if (changed) trashed++;
    else await destroyPiece(p.id);
  }
  for (const s of (await listSaved()).filter((x) => added.saved.includes(x.id))) await deleteSaved(s.id);
  for (const id of added.folders) await deleteFolder(id);
  const inUse = new Set(
    (
      await all(
        "SELECT label_id AS id FROM piece_labels WHERE piece_id NOT IN (SELECT id FROM pieces WHERE deleted_at IS NOT NULL) UNION SELECT label_id FROM saved_labels",
      )
    ).map((r) => String(r.id)),
  );
  for (const l of await listLabels()) if (added.labels.includes(l.id) && !inUse.has(l.id)) await deleteLabel(l.id);
  if (await one("SELECT id FROM research WHERE id = ?", [added.research])) await deleteResearch(added.research);
  await run("DELETE FROM settings WHERE key = 'samples'");
  return { trashed };
}
