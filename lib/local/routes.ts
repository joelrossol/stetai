import type { JobInput } from "@/lib/server/jobs";
import { kindOf, readDocument } from "@/lib/page";
import type { Finding, Piece, Saved } from "@/lib/types";
import { cleanUrl, hostOf } from "@/lib/url";
import { ApiError } from "./errors";
import type { Jobs } from "./jobs";
import type { Runner } from "./runner";
import type { Studio } from "./studio";

/** The screens ask for things by address, as they would from a server. This answers them from the studio. */

export interface Backend {
  studio: Studio;
  jobs: Jobs;
  claude: Runner;
}

/** What a link is before its page has been read. */
function bare(url: string) {
  const last = new URL(url).pathname.split("/").filter(Boolean).pop() ?? "";
  const words = decodeURIComponent(last)
    .replace(/\.\w{2,5}$/, "")
    .replace(/[-_+]+/g, " ")
    .trim();
  return {
    kind: kindOf(url),
    url,
    source: hostOf(url),
    title: /[a-z]{3}/i.test(words) && words.includes(" ") ? words[0].toUpperCase() + words.slice(1) : hostOf(url),
  };
}

async function saveLink(b: Backend, typed: string, extra: Partial<Saved>): Promise<unknown> {
  const url = cleanUrl(/^https?:\/\//i.test(typed.trim()) ? typed : `https://${typed.trim()}`);
  if (!url || !/\./.test(new URL(url).hostname)) throw new ApiError("That isn’t a web address.", 400);
  const html = extra.title ? null : await b.claude.readPage(url, false).catch(() => null);
  const page = html ? readDocument(new DOMParser().parseFromString(html, "text/html"), url) : bare(url);
  return b.studio.saveItem({ ...page, ...(extra.title ? { title: extra.title } : {}), highlights: extra.highlights ?? [] });
}

export async function answer(b: Backend, method: string, address: string, body: Record<string, unknown>): Promise<unknown> {
  const url = new URL(address, "https://stet.local");
  const [, , area, id, part, sub] = url.pathname.split("/");
  const s = b.studio;
  const at = `${method} ${area}${id ? "/:id" : ""}${part ? `/${part}` : ""}${sub ? "/:sub" : ""}`;
  switch (at) {
    case "GET bootstrap":
      return {
        ...s.overview(),
        claude: { mode: "app", apiKey: false, bridgeSeen: null, model: "" },
        jobs: b.jobs.active(),
        signIn: false,
        started: !s.demo,
        demo: s.demo,
        samples: false,
      };
    case "POST pieces":
      return s.createPiece(body as Partial<Piece>);
    case "GET pieces/:id":
      return s.getPiece(id);
    case "PATCH pieces/:id":
      return s.updatePiece(id, body as Partial<Piece>);
    case "DELETE pieces/:id":
      await s.erasePiece(id);
      return { ok: true };
    case "GET pieces/:id/versions":
      return s.listVersions(id);
    case "POST pieces/:id/versions":
      await s.saveVersion(id, "Saved by you");
      return s.listVersions(id);
    case "GET pieces/:id/versions/:sub":
      return s.getVersion(id, sub);
    case "POST pieces/:id/versions/:sub":
      return s.restoreVersion(id, sub);
    case "GET pieces/:id/reviews":
      return s.getReviews(id);
    case "POST pieces/:id/append":
      return s.append(id, String(body.savedId), String(body.highlightId));
    case "PATCH findings/:id":
      return s.decide(id, body.state as Finding["state"], (body.finalText as string | null) ?? null);
    case "POST folders":
      return s.createFolder(String(body.name ?? ""), (body.parentId as string | null) ?? null);
    case "PATCH folders/:id":
      await s.renameFolder(id, String(body.name ?? ""));
      return { ok: true };
    case "DELETE folders/:id":
      await s.deleteFolder(id);
      return { ok: true };
    case "POST labels": {
      const [label] = await s.ensureLabels([String(body.name ?? "")]);
      if (!label) throw new ApiError("Give the label a name.", 400);
      return label;
    }
    case "DELETE labels/:id":
      await s.deleteLabel(id);
      return { ok: true };
    case "POST saved":
      return body.fetch
        ? saveLink(b, String(body.fetch), { title: body.title as string, highlights: body.highlights as Saved["highlights"] })
        : s.saveItem(body as Partial<Saved>);
    case "GET saved/:id":
      return s.getSaved(id);
    case "PATCH saved/:id":
      return s.updateSaved(id, body as Partial<Saved>);
    case "DELETE saved/:id":
      await s.deleteSaved(id);
      return { ok: true };
    case "POST saved/:id/use":
      await s.markUsed(id, String(body.pieceId));
      return { ok: true };
    case "POST saved/:id/read": {
      const item = await s.getSaved(id);
      const html = await b.claude.readPage(item.url, true);
      if (!html) throw new ApiError("Couldn’t read that page. You can paste its text instead.", 422);
      const page = readDocument(new DOMParser().parseFromString(html, "text/html"), item.url);
      return s.updateSaved(id, {
        title: page.title,
        source: page.source,
        published: page.published,
        image: page.image,
        text: page.text,
      });
    }
    case "POST match": {
      const hits = await s.matchSaved(String(body.text ?? ""));
      return Promise.all(
        hits.map(async (h) => {
          const x = await s.getSaved(h.ref);
          return {
            id: x.id,
            kind: x.kind,
            title: x.title,
            source: x.source,
            url: x.url,
            highlights: x.highlights.slice(0, 3),
            snippet: h.snippet.replace(/[\x02\x03]/g, ""),
          };
        }),
      );
    }
    case "GET search":
      return s.search(url.searchParams.get("q") ?? "");
    case "GET jobs":
      return { jobs: b.jobs.active(), claude: { mode: "app", apiKey: false, bridgeSeen: null, model: "" } };
    case "POST jobs":
      return b.jobs.create(body as unknown as JobInput);
    case "GET jobs/:id":
      return b.jobs.get(id);
    case "DELETE jobs/:id":
      b.jobs.cancel(id);
      return { ok: true };
    case "GET research/:id":
      return b.jobs.research(id);
    case "DELETE research/:id":
      await s.deleteResearch(id);
      return { ok: true };
    case "PATCH settings":
      return s.patchSettings(body);
  }
  throw new ApiError("That isn’t available here.", 404);
}
