import { owner } from "@/lib/server/http";
import { cancelJob, getJob } from "@/lib/server/jobs";

export const GET = owner((_req, { id }) => getJob(id));
export const DELETE = owner(async (_req, { id }) => {
  await cancelJob(id);
  return { ok: true };
});
