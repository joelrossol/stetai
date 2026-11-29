/** Accepts only web addresses. Anything else (javascript:, data:, file:) is refused. */
export function safeUrl(u: string): string | null {
  try {
    const url = new URL(u.trim());
    if (url.protocol !== "https:" && url.protocol !== "http:") return null;
    return url.toString();
  } catch {
    return null;
  }
}

const TRACKING = /^(utm_\w+|fbclid|gclid|mc_cid|mc_eid|igshid|ref_src|si)$/;

/** The same page saved from two places should count once, so tracking extras and fragments are dropped. */
export function cleanUrl(u: string): string | null {
  const s = safeUrl(u);
  if (!s) return null;
  const url = new URL(s);
  for (const k of [...url.searchParams.keys()]) if (TRACKING.test(k)) url.searchParams.delete(k);
  url.hash = "";
  return url.toString();
}

/** A link that jumps to the exact passage, for browsers that support it. */
export function deepLink(u: string, quote: string): string {
  const s = safeUrl(u);
  if (!s) return "";
  const words = quote.trim().split(/\s+/);
  const enc = (t: string) => encodeURIComponent(t).replace(/-/g, "%2D");
  const frag = words.length > 12 ? `${enc(words.slice(0, 5).join(" "))},${enc(words.slice(-5).join(" "))}` : enc(words.join(" "));
  return s.includes("#") || !frag ? s : `${s}#:~:text=${frag}`;
}

export const hostOf = (u: string): string => {
  try {
    return new URL(u).hostname.replace(/^www\./, "");
  } catch {
    return "";
  }
};
