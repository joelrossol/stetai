import "server-only";
import { lookup } from "node:dns/promises";
import { isIP } from "node:net";
import type { SavedKind } from "@/lib/catalog";
import { cleanUrl, hostOf, safeUrl } from "@/lib/url";
import { HttpError } from "./http";

const MAX_BYTES = 3_000_000;

/** Addresses on private or local networks. Fetching one could reach things only this server can see. */
export function isPrivateAddress(ip: string): boolean {
  const v4 = ip.startsWith("::ffff:") ? ip.slice(7) : ip;
  if (isIP(v4) === 4) {
    const [a, b] = v4.split(".").map(Number);
    return (
      a === 0 ||
      a === 10 ||
      a === 127 ||
      a >= 224 ||
      (a === 100 && b >= 64 && b <= 127) ||
      (a === 169 && b === 254) ||
      (a === 172 && b >= 16 && b <= 31) ||
      (a === 192 && (b === 168 || b === 0)) ||
      (a === 198 && (b === 18 || b === 19))
    );
  }
  const s = ip.toLowerCase();
  return (
    s === "::" ||
    s === "::1" ||
    s.startsWith("fc") ||
    s.startsWith("fd") ||
    s.startsWith("fe8") ||
    s.startsWith("fe9") ||
    s.startsWith("fea") ||
    s.startsWith("feb") ||
    s.startsWith("ff")
  );
}

async function assertPublic(url: URL): Promise<void> {
  if (url.port && !["80", "443"].includes(url.port)) throw new HttpError(400, "Only ordinary web addresses can be saved.");
  const host = url.hostname.replace(/^\[|\]$/g, "");
  const addrs = isIP(host) ? [{ address: host }] : await lookup(host, { all: true }).catch(() => []);
  if (!addrs.length) throw new HttpError(400, "That site couldn’t be found.");
  if (addrs.some((a) => isPrivateAddress(a.address))) throw new HttpError(400, "That address is on a private network.");
}

async function getHtml(start: string): Promise<{ html: string; url: string }> {
  let url = new URL(start);
  for (let hop = 0; hop < 5; hop++) {
    await assertPublic(url);
    const res = await fetch(url, {
      redirect: "manual",
      signal: AbortSignal.timeout(12_000),
      headers: {
        "User-Agent": "Mozilla/5.0 (compatible; Stet/0.1; personal reading library)",
        Accept: "text/html,application/xhtml+xml",
      },
    });
    if (res.status >= 300 && res.status < 400 && res.headers.get("location")) {
      url = new URL(res.headers.get("location")!, url);
      if (!safeUrl(url.toString())) throw new HttpError(400, "That address isn’t a web page.");
      continue;
    }
    if (!res.ok) throw new HttpError(422, `The site answered with an error (${res.status}).`);
    if (!/html/i.test(res.headers.get("content-type") ?? "")) throw new HttpError(422, "That address isn’t a web page.");
    const reader = res.body?.getReader();
    const chunks: Uint8Array[] = [];
    let size = 0;
    while (reader) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.length;
      chunks.push(value);
      if (size > MAX_BYTES) {
        await reader.cancel();
        break;
      }
    }
    return { html: Buffer.concat(chunks).toString("utf8"), url: url.toString() };
  }
  throw new HttpError(422, "The site redirected too many times.");
}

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

export async function readPage(html: string, url: string): Promise<PageInfo> {
  const [{ parseHTML }, { Readability }] = await Promise.all([import("linkedom"), import("@mozilla/readability")]);
  const { document } = parseHTML(html);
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
    const article = new Readability(document as unknown as Document).parse();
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

export async function fetchPage(address: string): Promise<PageInfo> {
  const url = cleanUrl(/^https?:\/\//i.test(address.trim()) ? address : `https://${address.trim()}`);
  if (!url) throw new HttpError(400, "That isn’t a web address.");
  const page = await getHtml(url).catch((e) => {
    if (e instanceof HttpError) throw e;
    throw new HttpError(422, "The site didn’t answer.");
  });
  return readPage(page.html, page.url);
}
