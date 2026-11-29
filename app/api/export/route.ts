import { strToU8, zipSync, type Zippable } from "fflate";
import { toMarkdown } from "@/lib/doc/export";
import { imagesOf } from "@/lib/doc/model";
import { readFile } from "@/lib/server/files";
import { owner } from "@/lib/server/http";
import { listFolders } from "@/lib/server/organize";
import { getPiece, listPieces } from "@/lib/server/pieces";
import { getSaved, listSaved } from "@/lib/server/saved";

export const maxDuration = 300;

const slug = (s: string) =>
  s
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[^\p{L}\p{N}]+/gu, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 70) || "untitled";

/** Everything, as plain files: pieces as Markdown in their folders, pictures, and the saved library. */
export const GET = owner(async () => {
  const files: Zippable = {};
  const folders = await listFolders();
  const pathOf = (id: string | null): string => {
    const f = folders.find((x) => x.id === id);
    return f ? `${pathOf(f.parentId)}${slug(f.name)}/` : "";
  };
  const pictures = new Map<string, string>();
  for (const meta of await listPieces()) {
    const p = await getPiece(meta.id);
    const dir = p.deletedAt ? "trash/" : `pieces/${pathOf(p.folderId)}`;
    const depth = dir.split("/").length - 1;
    for (const src of [...imagesOf(p.doc), p.cover ?? ""]) {
      const id = src.match(/^\/api\/files\/(\w+)$/)?.[1];
      if (!id || pictures.has(src)) continue;
      const f = await readFile(id).catch(() => null);
      if (!f) continue;
      const name = `images/${id}.${f.mime.split("/")[1]}`;
      pictures.set(src, name);
      files[name] = [f.bytes, { level: 0 }];
    }
    let name = `${dir}${slug(p.title)}.md`;
    if (files[name]) name = `${dir}${slug(p.title)}-${p.id.slice(0, 5)}.md`;
    files[name] = strToU8(
      toMarkdown(p, { frontmatter: true, image: (s) => (pictures.has(s) ? "../".repeat(depth) + pictures.get(s) : s) }),
    );
  }
  const saved = await Promise.all((await listSaved()).map((s) => getSaved(s.id)));
  files["saved.json"] = strToU8(JSON.stringify(saved, null, 2));
  const zip = zipSync(files);
  return new Response(zip as unknown as BodyInit, {
    headers: {
      "Content-Type": "application/zip",
      "Content-Disposition": `attachment; filename="stet-${new Date().toISOString().slice(0, 10)}.zip"`,
    },
  });
});
