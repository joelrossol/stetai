import { strToU8, zipSync, type Zippable } from "fflate";
import { toMarkdown } from "@/lib/doc/export";
import { imagesOf } from "@/lib/doc/model";
import type { Studio } from "./studio";

const slug = (s: string) =>
  s
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[^\p{L}\p{N}]+/gu, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 70) || "untitled";

async function picture(src: string): Promise<{ bytes: Uint8Array; ext: string } | null> {
  try {
    const b = await (await fetch(src)).blob();
    if (!b.type.startsWith("image/")) return null;
    return {
      bytes: new Uint8Array(await b.arrayBuffer()),
      ext: b.type.split("/")[1].replace("jpeg", "jpg").replace("svg+xml", "svg"),
    };
  } catch {
    return null;
  }
}

/** Everything, as plain files: pieces as Markdown in their folders, pictures, and the saved library. */
export async function exportZip(studio: Studio): Promise<Uint8Array> {
  const files: Zippable = {};
  const { folders, saved } = studio.overview();
  const pathOf = (id: string | null): string => {
    const f = folders.find((x) => x.id === id);
    return f ? `${pathOf(f.parentId)}${slug(f.name)}/` : "";
  };
  const pictures = new Map<string, string>();
  for (const meta of studio.listPieces()) {
    const p = await studio.getPiece(meta.id);
    const dir = p.deletedAt ? "trash/" : `pieces/${pathOf(p.folderId)}`;
    const depth = dir.split("/").length - 1;
    for (const src of [...imagesOf(p.doc), p.cover ?? ""]) {
      if (!/^(\/_blob\/|data:image\/)/.test(src) || pictures.has(src)) continue;
      const f = await picture(src);
      if (!f) continue;
      const name = `images/picture-${pictures.size + 1}.${f.ext}`;
      pictures.set(src, name);
      files[name] = [f.bytes, { level: 0 }];
    }
    let name = `${dir}${slug(p.title)}.md`;
    if (files[name]) name = `${dir}${slug(p.title)}-${p.id.slice(0, 5)}.md`;
    files[name] = strToU8(
      toMarkdown(p, { frontmatter: true, image: (s) => (pictures.has(s) ? "../".repeat(depth) + pictures.get(s) : s) }),
    );
  }
  files["saved.json"] = strToU8(JSON.stringify(await Promise.all(saved.map((s) => studio.getSaved(s.id))), null, 2));
  return zipSync(files);
}
