import "server-only";
import { newId, now, one, run } from "./db";
import { HttpError } from "./http";

/** Pictures are shrunk in the browser before upload, so a few megabytes is plenty. */
const MAX = 4_000_000;

const SIGNATURES: [string, (b: Uint8Array) => boolean][] = [
  ["image/jpeg", (b) => b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff],
  ["image/png", (b) => b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47],
  ["image/gif", (b) => b[0] === 0x47 && b[1] === 0x49 && b[2] === 0x46],
  ["image/webp", (b) => b[0] === 0x52 && b[1] === 0x49 && b[2] === 0x46 && b[3] === 0x46 && b[8] === 0x57 && b[9] === 0x45],
];

/** Trusts the bytes rather than the name, so only real pictures are kept. */
export const sniff = (b: Uint8Array): string | null => SIGNATURES.find(([, test]) => test(b))?.[0] ?? null;

export async function saveFile(name: string, bytes: Uint8Array): Promise<{ id: string; url: string }> {
  if (bytes.length > MAX) throw new HttpError(413, "That picture is too large. Keep it under 4 MB.");
  const mime = sniff(bytes);
  if (!mime) throw new HttpError(415, "Use a JPEG, PNG, GIF or WebP picture.");
  const id = newId();
  await run("INSERT INTO files (id, name, mime, bytes, created_at) VALUES (?, ?, ?, ?, ?)", [
    id,
    name.slice(0, 200),
    mime,
    bytes as unknown as ArrayBuffer,
    now(),
  ]);
  return { id, url: `/api/files/${id}` };
}

export async function readFile(id: string): Promise<{ mime: string; name: string; bytes: Uint8Array }> {
  const r = await one("SELECT name, mime, bytes FROM files WHERE id = ?", [id]);
  if (!r) throw new HttpError(404, "That picture doesn’t exist.");
  return { mime: String(r.mime), name: String(r.name), bytes: new Uint8Array(r.bytes as ArrayBuffer) };
}
