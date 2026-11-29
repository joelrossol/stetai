import "server-only";
import type { Folder, Label } from "@/lib/types";
import { all, batch, newId, one, run } from "./db";
import { HttpError } from "./http";

export async function listFolders(): Promise<Folder[]> {
  const rows = await all("SELECT id, name, parent_id FROM folders ORDER BY position, name");
  return rows.map((r) => ({ id: String(r.id), name: String(r.name), parentId: r.parent_id ? String(r.parent_id) : null }));
}

export async function createFolder(name: string, parentId: string | null): Promise<Folder> {
  if (parentId) {
    const parent = await one("SELECT parent_id FROM folders WHERE id = ?", [parentId]);
    if (!parent) throw new HttpError(404, "That folder doesn’t exist.");
    if (parent.parent_id) throw new HttpError(400, "Folders can nest one level deep.");
  }
  const id = newId();
  await run("INSERT INTO folders (id, name, parent_id, position) VALUES (?, ?, ?, (SELECT COUNT(*) FROM folders))", [
    id,
    name,
    parentId,
  ]);
  return { id, name, parentId };
}

export const renameFolder = (id: string, name: string) => run("UPDATE folders SET name = ? WHERE id = ?", [name, id]);

/** Deleting a folder never deletes writing: its pieces become unfiled and its subfolders move up. */
export const deleteFolder = (id: string) =>
  batch([
    { sql: "UPDATE pieces SET folder_id = NULL WHERE folder_id = ?", args: [id] },
    { sql: "UPDATE folders SET parent_id = NULL WHERE parent_id = ?", args: [id] },
    { sql: "DELETE FROM folders WHERE id = ?", args: [id] },
  ]);

export async function listLabels(): Promise<Label[]> {
  return (await all("SELECT id, name FROM labels ORDER BY name")).map((r) => ({ id: String(r.id), name: String(r.name) }));
}

const clean = (s: string) => s.trim().replace(/^#/, "").replace(/\s+/g, " ").toLowerCase();

export async function ensureLabels(names: string[]): Promise<Label[]> {
  const wanted = [...new Set(names.map(clean).filter(Boolean))];
  if (!wanted.length) return [];
  await batch(wanted.map((n) => ({ sql: "INSERT OR IGNORE INTO labels (id, name) VALUES (?, ?)", args: [newId(), n] })));
  const have = await listLabels();
  return have.filter((l) => wanted.includes(l.name));
}

export const deleteLabel = (id: string) =>
  batch([
    { sql: "DELETE FROM piece_labels WHERE label_id = ?", args: [id] },
    { sql: "DELETE FROM saved_labels WHERE label_id = ?", args: [id] },
    { sql: "DELETE FROM labels WHERE id = ?", args: [id] },
  ]);
