import { z } from "zod";
import { body, owner } from "@/lib/server/http";
import { createToken, listTokens, SCOPES } from "@/lib/server/tokens";

export const GET = owner(() => listTokens());
export const POST = owner(async (req) => {
  const b = await body(req, z.object({ name: z.string().trim().min(1).max(80), scope: z.enum(SCOPES) }));
  return createToken(b.name, b.scope);
});
