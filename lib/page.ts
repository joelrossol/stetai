import { Readability } from "@mozilla/readability";
import type { SavedKind } from "./catalog";
import { cleanUrl, hostOf, safeUrl } from "./url";

export interface PageInfo {
  kind: SavedKind;
  title: string;
  url: string;
  source: string;
  published: string;
  image: string | null;
  text: string;
}

export function kindOf(url: string): SavedKind {
  const h = hostOf(url);
  if (/(^|\.)(youtube\.com|youtu\.be|vimeo\.com)$/.test(h)) return "Video";
  if (/(^|\.)(x\.com|twitter\.com|bsky\.app|threads\.net|threads\.com|mastodon\.social)$/.test(h)) return "Post";
  if (/(^|\.)(arxiv\.org|doi\.org|jstor\.org|ssrn\.com)$/.test(h)) return "Paper";
  return "Article";
}

/** Reads what a page is from its parsed document. The caller brings the parser, since servers and browsers differ. */
export function readDocument(document: Document, url: string): PageInfo {
  const meta = (...names: string[]) => {
    for (const n of names) {
      const c = document.querySelector(`meta[property="${n}"], meta[name="${n}"]`)?.getAttribute("content")?.trim();
      if (c) return c;
    }
    return "";
  };
  const rawImage = meta("og:image", "og:image:url", "twitter:image");
  let image: string | null = null;
  try {
    image = rawImage ? safeUrl(new URL(rawImage, url).toString()) : null;
  } catch {
    image = null;
  }
  const info = {
    title: meta("og:title", "twitter:title") || document.title?.trim() || hostOf(url),
    source: meta("og:site_name") || hostOf(url),
    published: (meta("article:published_time", "date", "datePublished", "pubdate") || "").slice(0, 10),
    description: meta("og:description", "description"),
  };
  let text = "";
  try {
    const article = new Readability(document).parse();
    text =
      article?.textContent
        ?.replace(/[ \t]+/g, " ")
        .replace(/\n\s*\n+/g, "\n\n")
        .trim() ?? "";
  } catch {
    // Some pages can't be read as an article. The title and description are still worth keeping.
  }
  return {
    kind: kindOf(url),
    title: info.title.slice(0, 600),
    url: cleanUrl(url) ?? url,
    source: info.source.slice(0, 200),
    published: info.published,
    image,
    text: (text || info.description).slice(0, 300_000),
  };
}
