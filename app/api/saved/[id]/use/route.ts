import { z } from "zod";
import { body, owner } from "@/lib/server/http";
import { markUsed } from "@/lib/server/saved";

export const POST = owner(async (req, { id }) => {
  await markUsed(id, (await body(req, z.object({ pieceId: z.string() }))).pieceId);
  return { ok: true };
});
