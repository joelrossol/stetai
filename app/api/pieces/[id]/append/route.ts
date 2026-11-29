import { z } from "zod";
import type { DocNode } from "@/lib/doc/model";
import { body, HttpError, owner } from "@/lib/server/http";
import { appendToPiece } from "@/lib/server/pieces";
import { getSaved, markUsed } from "@/lib/server/saved";

const schema = z.object({ savedId: z.string(), highlightId: z.string() });

/** Adds a saved highlight to the end of a piece, with its source. */
export const POST = owner(async (req, { id }) => {
  const { savedId, highlightId } = await body(req, schema);
  const s = await getSaved(savedId);
  const h = s.highlights.find((x) => x.id === highlightId);
  if (!h) throw new HttpError(404, "That highlight doesn’t exist.");
  const node: DocNode = {
    type: "sourceQuote",
    attrs: { savedId, source: s.source, title: s.kind === "Post" ? "" : s.title, url: s.url },
    content: [{ type: "text", text: h.text }],
  };
  const piece = await appendToPiece(id, [node, { type: "paragraph" }]);
  await markUsed(savedId, id);
  return piece;
});
