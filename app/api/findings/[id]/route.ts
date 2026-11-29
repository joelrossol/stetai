import { z } from "zod";
import { body, owner } from "@/lib/server/http";
import { decideFinding } from "@/lib/server/reviews";

const schema = z.object({
  state: z.enum(["open", "accepted", "edited", "rejected", "flagged", "noted", "muted"]),
  finalText: z.string().max(8000).nullable().default(null),
});

export const PATCH = owner(async (req, { id }) => {
  const b = await body(req, schema);
  return decideFinding(id, b.state, b.finalText);
});
