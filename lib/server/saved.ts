import "server-only";
import { z } from "zod";
import { SAVED_KINDS, type SavedKind } from "@/lib/catalog";
import { cleanUrl, safeUrl } from "@/lib/url";
import type { Saved, SavedMeta } from "@/lib/types";
import { all, batch, newId, now, one, run, type Row } from "./db";
import { HttpError } from "./http";
import { ensureLabels } from "./organize";
import { indexStatements } from "./search";

const str = (v: unknown) => String(v ?? "");
const META = `s.id, s.kind, s.title, s.url, s.source, s.published, s.image, s.length, s.created_at,
  (SELECT GROUP_CONCAT(l.name, char(31)) FROM saved_labels sl JOIN labels l ON l.id = sl.label_id WHERE sl.saved_id = s.id) AS labels,
  (SELECT GROUP_CONCAT(u.piece_id, char(31)) FROM uses u JOIN pieces p ON p.id = u.piece_id WHERE u.saved_id = s.id) AS used`;

const toMeta = (r: Row): SavedMeta => ({
  id: str(r.id),
  kind: str(r.kind) as SavedKind,
  title: str(r.title),
  url: str(r.url),
  source: str(r.source),
  published: str(r.published),
  image: r.image ? str(r.image) : null,
  length: str(r.length),
  labels: r.labels ? str(r.labels).split("\x1f").sort() : [],
  usedIn: r.used ? str(r.used).split("\x1f") : [],
  createdAt: str(r.created_at),
});

export async function listSaved(): Promise<SavedMeta[]> {
  return (await all(`SELECT ${META} FROM saved s ORDER BY s.created_at DESC`)).map(toMeta);
}

export async function getSaved(id: string): Promise<Saved> {
  const r = await one(`SELECT ${META}, s.text, s.note FROM saved s WHERE s.id = ?`, [id]);
  if (!r) throw new HttpError(404, "That saved item doesn’t exist.");
  const hl = await all("SELECT id, text, at FROM highlights WHERE saved_id = ? ORDER BY created_at", [id]);
  return {
    ...toMeta(r),
    text: str(r.text),
    note: str(r.note),
    highlights: hl.map((h) => ({ id: str(h.id), text: str(h.text), at: str(h.at) })),
  };
}

export const savedSchema = z.object({
  kind: z.enum(SAVED_KINDS).default("Article"),
  title: z.string().trim().min(1).max(600),
  url: z
    .string()
    .max(2000)
    .default("")
    .transform((u) => cleanUrl(u) ?? ""),
  source: z.string().max(200).default(""),
  published: z.string().max(60).default(""),
  image: z
    .string()
    .max(2000)
    .nullable()
    .default(null)
    .transform((u) => (u ? safeUrl(u) : null)),
  length: z.string().max(20).default(""),
  text: z.string().max(400_000).default(""),
  note: z.string().max(4000).default(""),
  labels: z.array(z.string().max(60)).max(30).default([]),
  highlights: z
    .array(z.object({ text: z.string().trim().min(1).max(4000), at: z.string().max(20).default("") }))
    .max(60)
    .default([]),
});

export const savedPatch = z
  .object({
    kind: z.enum(SAVED_KINDS),
    title: z.string().trim().min(1).max(600),
    note: z.string().max(4000),
    labels: z.array(z.string().max(60)).max(30),
    addHighlight: z.object({ text: z.string().trim().min(1).max(4000), at: z.string().max(20).default("") }),
    removeHighlight: z.string(),
  })
  .partial();

async function reindex(id: string): Promise<void> {
  const s = await getSaved(id);
  await batch(
    indexStatements("saved", id, `${s.title} ${s.source}`, [...s.highlights.map((h) => h.text), s.note, s.text].join("\n")),
  );
}

async function setLabels(id: string, names: string[]): Promise<void> {
  const labels = await ensureLabels(names);
  await batch([
    { sql: "DELETE FROM saved_labels WHERE saved_id = ?", args: [id] },
    ...labels.map((l) => ({ sql: "INSERT OR IGNORE INTO saved_labels (saved_id, label_id) VALUES (?, ?)", args: [id, l.id] })),
  ]);
}

const addHighlightSql = (id: string, h: { text: string; at: string }) => ({
  sql: "INSERT INTO highlights (id, saved_id, text, at, created_at) VALUES (?, ?, ?, ?, ?)",
  args: [newId(), id, h.text, h.at, now()],
});

/** Saving the same address again adds to the item that's already there and moves it to the top. */
export async function saveItem(input: z.input<typeof savedSchema>): Promise<{ saved: Saved; existed: boolean }> {
  const v = savedSchema.parse(input);
  const dupe = v.url ? await one("SELECT id FROM saved WHERE url = ?", [v.url]) : null;
  const id = dupe ? str(dupe.id) : newId();
  if (dupe) {
    const cur = await getSaved(id);
    const fresh = v.highlights.filter((h) => !cur.highlights.some((c) => c.text === h.text));
    await batch([
      {
        sql: "UPDATE saved SET created_at = ?, text = CASE WHEN length(?) > length(text) THEN ? ELSE text END, image = COALESCE(image, ?) WHERE id = ?",
        args: [now(), v.text, v.text, v.image, id],
      },
      ...(v.note
        ? [
            {
              sql: "UPDATE saved SET note = CASE WHEN note = '' THEN ? ELSE note || char(10) || ? END WHERE id = ?",
              args: [v.note, v.note, id],
            },
          ]
        : []),
      ...fresh.map((h) => addHighlightSql(id, h)),
    ]);
    if (v.labels.length) await setLabels(id, [...cur.labels, ...v.labels]);
  } else {
    await batch([
      {
        sql: "INSERT INTO saved (id, kind, title, url, source, published, image, length, text, note, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
        args: [id, v.kind, v.title, v.url, v.source, v.published, v.image, v.length, v.text, v.note, now()],
      },
      ...v.highlights.map((h) => addHighlightSql(id, h)),
    ]);
    if (v.labels.length) await setLabels(id, v.labels);
  }
  await reindex(id);
  return { saved: await getSaved(id), existed: Boolean(dupe) };
}

export async function updateSaved(id: string, p: z.infer<typeof savedPatch>): Promise<Saved> {
  await getSaved(id);
  if (p.kind) await run("UPDATE saved SET kind = ? WHERE id = ?", [p.kind, id]);
  if (p.title) await run("UPDATE saved SET title = ? WHERE id = ?", [p.title, id]);
  if (p.note !== undefined) await run("UPDATE saved SET note = ? WHERE id = ?", [p.note, id]);
  if (p.labels) await setLabels(id, p.labels);
  if (p.addHighlight) await batch([addHighlightSql(id, p.addHighlight)]);
  if (p.removeHighlight) await run("DELETE FROM highlights WHERE id = ? AND saved_id = ?", [p.removeHighlight, id]);
  await reindex(id);
  return getSaved(id);
}

export const deleteSaved = (id: string) =>
  batch([
    ...["highlights", "saved_labels", "uses"].map((t) => ({ sql: `DELETE FROM ${t} WHERE saved_id = ?`, args: [id] })),
    { sql: "DELETE FROM search WHERE kind = 'saved' AND ref = ?", args: [id] },
    { sql: "DELETE FROM saved WHERE id = ?", args: [id] },
  ]);

export const markUsed = (savedId: string, pieceId: string) =>
  run("INSERT OR IGNORE INTO uses (saved_id, piece_id) VALUES (?, ?)", [savedId, pieceId]);
