import { z } from "zod";
import { body, owner } from "@/lib/server/http";
import { deleteFolder, renameFolder } from "@/lib/server/organize";

export const PATCH = owner(async (req, { id }) => {
  await renameFolder(id, (await body(req, z.object({ name: z.string().trim().min(1).max(80) }))).name);
  return { ok: true };
});
export const DELETE = owner((_req, { id }) => deleteFolder(id));
