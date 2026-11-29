import { readFile } from "@/lib/server/files";
import { owner } from "@/lib/server/http";

export const GET = owner(async (_req, { id }) => {
  const f = await readFile(id);
  return new Response(f.bytes as unknown as BodyInit, {
    headers: {
      "Content-Type": f.mime,
      "Cache-Control": "private, max-age=31536000, immutable",
      "Content-Security-Policy": "default-src 'none'",
    },
  });
});
