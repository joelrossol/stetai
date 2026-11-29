/** The address of your Stet and its token are kept in this browser only, and sent nowhere else. */
export async function settings() {
  const { url = "", token = "" } = await chrome.storage.local.get(["url", "token"]);
  return { url, token };
}

/**
 * Runs inside the page you're saving, and only when you ask. It must stand alone, because Chrome copies it there.
 * Reading the page here, rather than from a server, is what lets pages you're signed in to be saved.
 */
export function readPage() {
  const meta = (...names) => {
    for (const n of names) {
      const v = document.querySelector(`meta[property="${n}"], meta[name="${n}"]`)?.content?.trim();
      if (v) return v;
    }
    return "";
  };
  const abs = (u) => {
    try {
      return u ? new URL(u, location.href).href : null;
    } catch {
      return null;
    }
  };
  const tidy = (s) =>
    (s ?? "")
      .replace(/[ \t]+/g, " ")
      .replace(/\n\s*\n+/g, "\n\n")
      .trim();
  const host = location.hostname.replace(/^www\./, "");
  const out = {
    url: document.querySelector('link[rel="canonical"]')?.href || location.href,
    title: meta("og:title", "twitter:title") || document.title,
    source: meta("og:site_name") || host,
    published: (
      meta("article:published_time", "date", "datePublished") ||
      document.querySelector("time[datetime]")?.dateTime ||
      ""
    ).slice(0, 10),
    image: abs(meta("og:image", "twitter:image")),
    highlight: tidy(getSelection()?.toString()).slice(0, 4000),
    text: "",
    length: "",
    at: "",
  };
  const clock = (n) => {
    const s = Math.floor(n);
    const p = (x) => String(x).padStart(2, "0");
    return s >= 3600
      ? `${Math.floor(s / 3600)}:${p(Math.floor(s / 60) % 60)}:${p(s % 60)}`
      : `${Math.floor(s / 60)}:${p(s % 60)}`;
  };
  if (/(^|\.)youtube\.com$/.test(host) && location.pathname === "/watch") {
    const v = document.querySelector("video");
    out.url = `https://www.youtube.com/watch?v=${new URLSearchParams(location.search).get("v")}`;
    out.title = document.querySelector("h1.ytd-watch-metadata")?.textContent?.trim() || document.title.replace(/ - YouTube$/, "");
    out.source = document.querySelector("ytd-channel-name a")?.textContent?.trim() || "YouTube";
    out.text = tidy(document.querySelector("#description-inline-expander")?.innerText).slice(0, 20000);
    if (v?.duration) out.length = clock(v.duration);
    if (v?.currentTime > 5) out.at = clock(v.currentTime);
    return out;
  }
  if (/^(x|twitter)\.com$/.test(host) && /\/status\/\d+/.test(location.pathname)) {
    const post =
      [...document.querySelectorAll("article")].find((a) =>
        a.querySelector(`a[href*="${location.pathname.match(/\/status\/\d+/)[0]}"]`),
      ) ?? document.querySelector("article");
    const words = tidy(post?.querySelector('[data-testid="tweetText"]')?.innerText);
    out.url = location.origin + location.pathname.match(/^\/[^/]+\/status\/\d+/)[0];
    out.source = "@" + location.pathname.split("/")[1];
    if (words) {
      out.title = words.slice(0, 600);
      out.highlight ||= words.slice(0, 4000);
    }
    out.published = post?.querySelector("time")?.dateTime?.slice(0, 10) ?? "";
    out.image = null;
    return out;
  }
  // The part of the page with the most paragraph text is taken as the article.
  let best = document.querySelector("article") ?? document.querySelector("main");
  if (!best || best.innerText.length < 400) {
    const scores = new Map();
    for (const p of document.querySelectorAll("p"))
      if (p.innerText.length > 60 && p.parentElement)
        scores.set(p.parentElement, (scores.get(p.parentElement) ?? 0) + p.innerText.length);
    best = [...scores].sort((a, b) => b[1] - a[1])[0]?.[0] ?? best;
  }
  const paras = best
    ? [...best.querySelectorAll("p, h2, h3, blockquote, li")].map((e) => tidy(e.innerText)).filter((t) => t.length > 1)
    : [];
  out.text = (paras.length > 2 ? paras.join("\n\n") : tidy((best ?? document.body).innerText)).slice(0, 300000);
  return out;
}

export async function send(payload) {
  const { url, token } = await settings();
  if (!url || !token) throw new Error("Add your Stet address and token in the extension's options.");
  let res;
  try {
    res = await fetch(`${url}/api/capture`, {
      method: "POST",
      headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
  } catch {
    throw new Error("Couldn't reach Stet.");
  }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error ?? `Stet answered ${res.status}.`);
  return data;
}

export async function readTab(tabId) {
  const [{ result }] = await chrome.scripting.executeScript({ target: { tabId }, func: readPage });
  return result;
}
