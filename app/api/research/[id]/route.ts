import { owner } from "@/lib/server/http";
import { deleteResearch, getResearch } from "@/lib/server/jobs";

export const GET = owner((_req, { id }) => getResearch(id));
export const DELETE = owner(async (_req, { id }) => {
  await deleteResearch(id);
  return { ok: true };
});
