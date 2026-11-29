import { z } from "zod";
import { fetchPage, kindOf } from "@/lib/server/fetch-page";
import { body, HttpError, toResponse } from "@/lib/server/http";
import { saveItem } from "@/lib/server/saved";
import { checkToken } from "@/lib/server/tokens";

const schema = z.object({
  url: z.string().max(2000),
  title: z.string().max(600).default(""),
  source: z.string().max(200).default(""),
  published: z.string().max(60).default(""),
  image: z.string().max(2000).nullable().default(null),
  text: z.string().max(400_000).default(""),
  length: z.string().max(20).default(""),
  note: z.string().max(4000).default(""),
  labels: z.array(z.string().max(60)).max(30).default([]),
  highlight: z.string().max(4000).default(""),
  at: z.string().max(20).default(""),
});

/** Where the browser extension sends things. It can add to the library and nothing else. */
export async function POST(req: Request): Promise<Response> {
  try {
    if (!(await checkToken(req, ["capture"]))) throw new HttpError(401, "That token isn’t valid. Make a new one in Settings.");
    const b = await body(req, schema);
    // A saved link arrives without its text, so the page is read from here if the site allows it.
    const page = b.text || b.highlight ? null : await fetchPage(b.url).catch(() => null);
    const { saved, existed } = await saveItem({
      kind: kindOf(b.url),
      title: b.title || page?.title || b.url,
      url: b.url,
      source: b.source || page?.source || "",
      published: b.published || page?.published || "",
      image: b.image ?? page?.image ?? null,
      length: b.length,
      text: b.text || page?.text || "",
      note: b.note,
      labels: b.labels,
      highlights: b.highlight ? [{ text: b.highlight, at: b.at }] : [],
    });
    return Response.json({ id: saved.id, title: saved.title, existed, used: saved.usedIn.length });
  } catch (e) {
    return toResponse(e);
  }
}
