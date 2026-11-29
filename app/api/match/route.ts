import { z } from "zod";
import { body, owner } from "@/lib/server/http";
import { getSaved } from "@/lib/server/saved";
import { matchSaved } from "@/lib/server/search";

/** Saved items that fit a passage, with their best highlight. No AI involved. */
export const POST = owner(async (req) => {
  const { text } = await body(req, z.object({ text: z.string().max(200_000) }));
  const hits = await matchSaved(text, 8);
  return Promise.all(
    hits.map(async (h) => {
      const s = await getSaved(h.ref);
      return {
        id: s.id,
        kind: s.kind,
        title: s.title,
        source: s.source,
        url: s.url,
        highlights: s.highlights.slice(0, 3),
        snippet: h.snippet.replace(/[\x02\x03]/g, ""),
      };
    }),
  );
});
