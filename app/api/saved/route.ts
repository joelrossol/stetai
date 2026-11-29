import { z } from "zod";
import { fetchPage } from "@/lib/server/fetch-page";
import { body, owner } from "@/lib/server/http";
import { saveItem, savedSchema } from "@/lib/server/saved";

const schema = z.union([z.object({ fetch: z.string().trim().min(3).max(2000) }), savedSchema]);

/** Saves a page by its address, or an item whose details are already known. */
export const POST = owner(async (req) => {
  const b = await body(req, schema);
  return saveItem("fetch" in b ? await fetchPage(b.fetch) : b);
});
