import { z } from "zod";
import { RATINGS, SAVED_KINDS } from "@/lib/catalog";

/** What Claude hands back for each kind of request. The same shapes are used by all three connections. */

export const reviewOut = z.object({
  summary: z.string().describe("Two or three plain sentences on how the piece does in this review."),
  findings: z.array(
    z.object({
      category: z.string().describe("One of the category names you were given, exactly."),
      rating: z.enum(RATINGS),
      tone: z
        .enum(["error", "style", "note"])
        .describe("error: objectively wrong. style: a matter of taste with a suggested change. note: an observation."),
      label: z.string().describe("Two to five words naming the point."),
      why: z.string().describe("One or two sentences to the writer, pointing at something specific in the text."),
      block: z.number().describe("The number of the block this is about."),
      joins_to: z.number().nullable().describe("Flow review only: the number of the next paragraph. Otherwise null."),
      quote: z
        .string()
        .describe(
          "Words copied exactly from that block, long enough to appear only once in it. Empty only when the whole block is meant.",
        ),
      action: z.enum(["replace", "replace_all", "insert_before", "insert_after", "note", "link"]),
      text: z.string().describe("replace: the new words (empty to delete). insert: the sentence to add. Otherwise empty."),
      alternatives: z
        .array(z.object({ label: z.string(), text: z.string() }))
        .describe("Up to three other versions of text, or an empty list."),
      scale: z
        .object({ labels: z.array(z.string()), at: z.number() })
        .nullable()
        .describe("Prose review only: a word scale and the position on it, from 0. Otherwise null."),
      saved_id: z.string().nullable().describe("link: the id of the library item. Otherwise null."),
    }),
  ),
});

export const reportOut = z.object({
  headline: z.string().describe("The verdict in under eight words."),
  summary: z.string().describe("Two or three sentences: what must happen before this runs, and what is best about it."),
  ratings: z.array(
    z.object({ category: z.string(), rating: z.enum(RATINGS), verdict: z.string().describe("One short sentence.") }),
  ),
});

export const letterOut = z.object({
  paragraphs: z.array(z.string()).describe("Two short paragraphs on what works and what the piece is really about."),
  fixes: z.array(z.object({ text: z.string(), block: z.number() })).describe("The two to four things to fix first, in order."),
  question: z.string().describe("One question the piece leaves the reader with."),
});

export const alternativeOut = z.object({ text: z.string() });

export const sourcesOut = z.object({
  verdict: z.enum(["Well supported", "Partly supported", "Contested", "Not supported"]),
  note: z.string(),
  picks: z.array(
    z.object({
      role: z.enum(["Strongest evidence", "Most forceful quote", "Best case against you", "Also useful"]),
      title: z.string(),
      url: z.string(),
      publisher: z.string(),
      kind: z.enum(SAVED_KINDS),
      quote: z.string().describe("Words copied exactly from the source."),
      saved_id: z.string().nullable(),
    }),
  ),
});

export const researchOut = z.object({
  brief: z.array(z.string()).describe("Two or three short paragraphs. Point to sources with numbers like [1]."),
  sources: z.array(
    z.object({
      title: z.string(),
      url: z.string(),
      publisher: z.string(),
      kind: z.enum(SAVED_KINDS),
      date: z.string(),
      stance: z.enum(["agrees", "disagrees", "context"]),
      quote: z.string().describe("Words copied exactly from the page."),
    }),
  ),
});

export const OUT = {
  review: reviewOut,
  report: reportOut,
  letter: letterOut,
  alternative: alternativeOut,
  sources: sourcesOut,
  research: researchOut,
} as const;

export function jsonSchema(kind: keyof typeof OUT): Record<string, unknown> {
  const { $schema: _drop, ...schema } = z.toJSONSchema(OUT[kind]) as Record<string, unknown>;
  void _drop;
  return schema;
}
