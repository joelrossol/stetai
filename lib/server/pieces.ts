import "server-only";
import { z } from "zod";
import { PIECE_TYPES, STATUSES, type PieceType, type Status } from "@/lib/catalog";
import { docText, docWords, emptyDoc, excerptOf, type DocNode } from "@/lib/doc/model";

export { numberedText } from "@/lib/doc/model";
import type { Piece, PieceMeta, VersionMeta } from "@/lib/types";
import { all, batch, newId, now, one, run, type Row } from "./db";
import { HttpError } from "./http";
import { ensureLabels } from "./organize";
import { indexStatements } from "./search";

const str = (v: unknown) => String(v ?? "");

const META = `p.id, p.title, p.type, p.status, p.folder_id, p.excerpt, p.words, p.due, p.published_at, p.created_at, p.updated_at, p.deleted_at,
  (SELECT GROUP_CONCAT(l.name, char(31)) FROM piece_labels pl JOIN labels l ON l.id = pl.label_id WHERE pl.piece_id = p.id) AS labels`;

function toMeta(r: Row): PieceMeta {
  return {
    id: str(r.id),
    title: str(r.title),
    type: str(r.type) as PieceType,
    status: str(r.status) as Status,
    folderId: r.folder_id ? str(r.folder_id) : null,
    labels: r.labels ? str(r.labels).split("\x1f").sort() : [],
    excerpt: str(r.excerpt),
    words: Number(r.words),
    due: r.due ? str(r.due) : null,
    publishedAt: r.published_at ? str(r.published_at) : null,
    createdAt: str(r.created_at),
    updatedAt: str(r.updated_at),
    deletedAt: r.deleted_at ? str(r.deleted_at) : null,
  };
}

export async function listPieces(): Promise<PieceMeta[]> {
  return (await all(`SELECT ${META} FROM pieces p ORDER BY p.updated_at DESC`)).map(toMeta);
}

export async function getPiece(id: string): Promise<Piece> {
  const r = await one(`SELECT ${META}, p.dek, p.kicker, p.work, p.issue, p.cover, p.doc, p.rev FROM pieces p WHERE p.id = ?`, [
    id,
  ]);
  if (!r) throw new HttpError(404, "That piece doesn’t exist.");
  return {
    ...toMeta(r),
    dek: str(r.dek),
    kicker: str(r.kicker),
    work: str(r.work),
    issue: str(r.issue),
    cover: r.cover ? str(r.cover) : null,
    doc: JSON.parse(str(r.doc)) as DocNode,
    rev: Number(r.rev),
  };
}

const typeSchema = z.enum(Object.keys(PIECE_TYPES) as [PieceType, ...PieceType[]]);
const date = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
/** Documents are the editor's JSON. The size cap keeps one runaway paste from filling the database. */
const docSchema = z.custom<DocNode>(
  (v) => typeof v === "object" && v !== null && (v as DocNode).type === "doc" && JSON.stringify(v).length < 2_000_000,
  "The document is invalid or too large.",
);

export const createSchema = z.object({
  title: z.string().max(400).default(""),
  type: typeSchema.default("blog"),
  status: z.enum(STATUSES).default("Draft"),
  folderId: z.string().nullable().default(null),
  labels: z.array(z.string().max(60)).max(30).default([]),
  dek: z.string().max(1000).default(""),
  kicker: z.string().max(120).default(""),
  work: z.string().max(300).default(""),
  issue: z.string().max(40).default(""),
  cover: z.string().max(500).nullable().default(null),
  due: date.nullable().default(null),
  publishedAt: date.nullable().default(null),
  doc: docSchema.optional(),
});

export const patchSchema = z
  .object({
    rev: z.number().int(),
    title: z.string().max(400),
    type: typeSchema,
    status: z.enum(STATUSES),
    folderId: z.string().nullable(),
    labels: z.array(z.string().max(60)).max(30),
    dek: z.string().max(1000),
    kicker: z.string().max(120),
    work: z.string().max(300),
    issue: z.string().max(40),
    cover: z.string().max(500).nullable(),
    due: date.nullable(),
    publishedAt: date.nullable(),
    deleted: z.boolean(),
    doc: docSchema,
  })
  .partial();

export async function createPiece(input: z.input<typeof createSchema>): Promise<Piece> {
  const v = createSchema.parse(input);
  const id = newId();
  const t = now();
  const doc = v.doc ?? emptyDoc();
  await batch([
    {
      sql: `INSERT INTO pieces (id, title, type, status, folder_id, dek, kicker, work, issue, cover, due, published_at, doc, excerpt, words, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      args: [
        id,
        v.title,
        v.type,
        v.status,
        v.folderId,
        v.dek,
        v.kicker,
        v.work,
        v.issue,
        v.cover,
        v.due,
        v.publishedAt,
        JSON.stringify(doc),
        excerptOf(doc),
        docWords(doc),
        t,
        t,
      ],
    },
    ...indexStatements("piece", id, v.title, docText(doc)),
  ]);
  if (v.labels.length) await setLabels(id, v.labels);
  return getPiece(id);
}

async function setLabels(id: string, names: string[]): Promise<void> {
  const labels = await ensureLabels(names);
  await batch([
    { sql: "DELETE FROM piece_labels WHERE piece_id = ?", args: [id] },
    ...labels.map((l) => ({ sql: "INSERT OR IGNORE INTO piece_labels (piece_id, label_id) VALUES (?, ?)", args: [id, l.id] })),
  ]);
}

const COLUMNS = {
  title: "title",
  type: "type",
  status: "status",
  folderId: "folder_id",
  dek: "dek",
  kicker: "kicker",
  work: "work",
  issue: "issue",
  cover: "cover",
  due: "due",
  publishedAt: "published_at",
} as const;

/**
 * Saves changes. Text changes carry the revision they started from; if another window saved first,
 * nothing is overwritten and the caller gets the newer copy back.
 */
export async function updatePiece(id: string, patch: z.infer<typeof patchSchema>): Promise<Piece> {
  const cur = await getPiece(id);
  if (patch.doc && patch.rev !== undefined && patch.rev !== cur.rev)
    throw new HttpError(409, "This piece was changed somewhere else.", cur);
  const sets: string[] = [];
  const args: (string | number | null)[] = [];
  for (const [k, col] of Object.entries(COLUMNS)) {
    const v = patch[k as keyof typeof COLUMNS];
    if (v !== undefined) {
      sets.push(`${col} = ?`);
      args.push(v);
    }
  }
  if (patch.deleted !== undefined) {
    sets.push("deleted_at = ?");
    args.push(patch.deleted ? now() : null);
  }
  if (patch.status === "Published" && cur.status !== "Published" && patch.publishedAt === undefined && !cur.publishedAt) {
    sets.push("published_at = ?");
    args.push(now().slice(0, 10));
  }
  const doc = patch.doc ?? cur.doc;
  if (patch.doc) {
    sets.push("doc = ?", "excerpt = ?", "words = ?", "rev = rev + 1");
    args.push(JSON.stringify(doc), excerptOf(doc), docWords(doc));
  }
  const touched = sets.length > 0;
  if (touched) {
    sets.push("updated_at = ?");
    args.push(now());
    if (patch.doc) {
      const n = await run(`UPDATE pieces SET ${sets.join(", ")} WHERE id = ? AND rev = ?`, [...args, id, cur.rev]);
      if (!n) throw new HttpError(409, "This piece was changed somewhere else.", await getPiece(id));
    } else await run(`UPDATE pieces SET ${sets.join(", ")} WHERE id = ?`, [...args, id]);
  }
  if (patch.doc || patch.title !== undefined) await batch(indexStatements("piece", id, patch.title ?? cur.title, docText(doc)));
  if (patch.labels) await setLabels(id, patch.labels);
  return getPiece(id);
}

export async function destroyPiece(id: string): Promise<void> {
  const cur = await getPiece(id);
  if (!cur.deletedAt) throw new HttpError(400, "Move the piece to the Trash first.");
  await batch([
    ...["piece_labels", "versions", "reviews", "findings", "uses"].map((t) => ({
      sql: `DELETE FROM ${t} WHERE piece_id = ?`,
      args: [id],
    })),
    { sql: "DELETE FROM jobs WHERE piece_id = ?", args: [id] },
    { sql: "DELETE FROM search WHERE kind = 'piece' AND ref = ?", args: [id] },
    { sql: "DELETE FROM pieces WHERE id = ?", args: [id] },
  ]);
}

/* ---------- versions ---------- */

export async function listVersions(pieceId: string): Promise<VersionMeta[]> {
  const rows = await all(
    "SELECT id, title, reason, words, created_at FROM versions WHERE piece_id = ? ORDER BY created_at DESC LIMIT 200",
    [pieceId],
  );
  return rows.map((r) => ({
    id: str(r.id),
    title: str(r.title),
    reason: str(r.reason),
    words: Number(r.words),
    createdAt: str(r.created_at),
  }));
}

/** Keeps a copy of the piece as it is now. Skips it when the newest version already matches. */
export async function saveVersion(pieceId: string, reason: string): Promise<void> {
  const p = await getPiece(pieceId);
  const doc = JSON.stringify(p.doc);
  const last = await one("SELECT doc, title FROM versions WHERE piece_id = ? ORDER BY created_at DESC LIMIT 1", [pieceId]);
  if (last && str(last.doc) === doc && str(last.title) === p.title && reason !== "Saved by you") return;
  await run("INSERT INTO versions (id, piece_id, title, reason, doc, words, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)", [
    newId(),
    pieceId,
    p.title,
    reason,
    doc,
    p.words,
    now(),
  ]);
  await run(
    "DELETE FROM versions WHERE piece_id = ? AND id NOT IN (SELECT id FROM versions WHERE piece_id = ? ORDER BY created_at DESC LIMIT 200)",
    [pieceId, pieceId],
  );
}

export async function getVersion(pieceId: string, id: string): Promise<VersionMeta & { doc: DocNode }> {
  const r = await one("SELECT * FROM versions WHERE id = ? AND piece_id = ?", [id, pieceId]);
  if (!r) throw new HttpError(404, "That version doesn’t exist.");
  return {
    id: str(r.id),
    title: str(r.title),
    reason: str(r.reason),
    words: Number(r.words),
    createdAt: str(r.created_at),
    doc: JSON.parse(str(r.doc)) as DocNode,
  };
}

export async function restoreVersion(pieceId: string, id: string): Promise<Piece> {
  const v = await getVersion(pieceId, id);
  await saveVersion(pieceId, "Before restoring an older version");
  const cur = await getPiece(pieceId);
  return updatePiece(pieceId, { doc: v.doc, title: v.title, rev: cur.rev });
}

/** Adds blocks to the end of a piece, from the saved library or from Claude. */
export async function appendToPiece(pieceId: string, nodes: DocNode[]): Promise<Piece> {
  const cur = await getPiece(pieceId);
  const content = cur.doc.content ?? [];
  const last = content[content.length - 1];
  const trimmed = last && last.type === "paragraph" && !last.content?.length ? content.slice(0, -1) : content;
  return updatePiece(pieceId, { doc: { type: "doc", content: [...trimmed, ...nodes] }, rev: cur.rev });
}
