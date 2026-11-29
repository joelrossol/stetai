import { z } from "zod";
import { body, HttpError, owner } from "@/lib/server/http";
import { ensureLabels } from "@/lib/server/organize";

export const POST = owner(async (req) => {
  const [label] = await ensureLabels([(await body(req, z.object({ name: z.string().trim().min(1).max(60) }))).name]);
  if (!label) throw new HttpError(400, "Give the label a name.");
  return label;
});
