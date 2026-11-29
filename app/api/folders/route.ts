import { z } from "zod";
import { body, owner } from "@/lib/server/http";
import { createFolder } from "@/lib/server/organize";

const schema = z.object({ name: z.string().trim().min(1).max(80), parentId: z.string().nullable().default(null) });

export const POST = owner(async (req) => {
  const b = await body(req, schema);
  return createFolder(b.name, b.parentId);
});
