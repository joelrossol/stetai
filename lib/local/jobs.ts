import { CATEGORIES, DESKS, type Desk } from "@/lib/catalog";
import {
  alternativeTask,
  letterTask,
  reportTask,
  researchTask,
  reviewTask,
  sourcesTask,
  type PieceContext,
} from "@/lib/claude/prompts";
import { checkFindings } from "@/lib/claude/validate";
import { findQuote } from "@/lib/doc/anchor";
import { follow, placed, snapshot } from "@/lib/doc/follow";
import { blocksOf, docText, numberedText } from "@/lib/doc/model";
import type { Job, JobKind, ResearchRun, SourcePick } from "@/lib/types";
import { safeUrl } from "@/lib/url";
import type { JobInput } from "@/lib/server/jobs";
import { ApiError, missing } from "./errors";
import type { Runner } from "./runner";
import { newId, now, type Studio } from "./studio";

/** Requests to Claude. They run in this window, so closing it stops them. */

/** Reviews that weigh the whole piece get Claude's most capable model. */
const DEEP: JobKind[] = ["report", "letter"];

export class Jobs {
  private jobs = new Map<string, Job>();
  private stops = new Map<string, AbortController>();
  constructor(
    private studio: Studio,
    private claude: Runner,
  ) {}

  active = (): Job[] => [...this.jobs.values()].filter((j) => j.status === "running");
  get(id: string): Job {
    const j = this.jobs.get(id);
    if (!j) throw missing("request");
    return j;
  }
  cancel(id: string): void {
    const j = this.jobs.get(id);
    if (j?.status !== "running") return;
    this.jobs.set(id, { ...j, status: "canceled" });
    this.stops.get(id)?.abort();
  }

  async create(input: JobInput): Promise<Job> {
    if (this.claude.off) throw new ApiError(this.claude.off, 409);
    const pieceId = "pieceId" in input ? input.pieceId : null;
    if (pieceId && !docText((await this.studio.getPiece(pieceId)).doc).trim()) throw new ApiError("Write something first.", 400);
    const same = this.active().find((j) => JSON.stringify(j.input) === JSON.stringify(input));
    if (same) return same;
    if (pieceId && (input.kind === "review" || input.kind === "report"))
      await this.studio.saveVersion(
        pieceId,
        input.kind === "review" ? `Before the ${DESKS[input.desk].name} review` : "Before the full report",
      );
    const job: Job = {
      id: newId(),
      kind: input.kind,
      pieceId,
      input: input as unknown as Record<string, unknown>,
      status: "running",
      runner: "app",
      error: null,
      output: null,
      createdAt: now(),
    };
    this.jobs.set(job.id, job);
    if (input.kind === "research")
      await this.studio.keepResearch({
        id: newId(),
        jobId: job.id,
        question: input.question,
        createdAt: now(),
        brief: [],
        sources: [],
        error: null,
      });
    const stop = new AbortController();
    this.stops.set(job.id, stop);
    void this.work(job, input, stop.signal);
    return job;
  }

  private async work(job: Job, input: JobInput, signal: AbortSignal): Promise<void> {
    const end = (p: Partial<Job>) => {
      const cur = this.jobs.get(job.id)!;
      if (cur.status === "running") this.jobs.set(job.id, { ...cur, ...p });
    };
    try {
      end({ status: "done", output: await this.run(job, input, signal) });
    } catch (e) {
      const error = e instanceof Error ? e.message : "Something went wrong.";
      if (input.kind === "research") {
        const r = this.studio.findResearch(job.id);
        await this.studio.keepResearch({ ...r, error }).catch(() => null);
      }
      end({ status: "error", error });
    }
    this.stops.delete(job.id);
  }

  private async context(pieceId: string, library: string | null): Promise<{ p: PieceContext; seen: string[] }> {
    const piece = await this.studio.getPiece(pieceId);
    const items: PieceContext["library"] = [];
    if (library !== null)
      for (const h of await this.studio.matchSaved(library || docText(piece.doc), 10)) {
        const s = await this.studio.getSaved(h.ref);
        items.push({
          id: s.id,
          title: s.title,
          source: `${s.source} ${s.url}`.trim(),
          text: [...s.highlights.map((x) => `"${x.text}"`), s.text.slice(0, 900)].filter(Boolean).join("\n"),
        });
      }
    const earlier = this.studio
      .listPieces()
      .filter((x) => x.id !== pieceId && x.status === "Published" && !x.deletedAt)
      .slice(0, 30)
      .map((x) => ({ title: x.title, excerpt: x.excerpt }));
    return {
      p: { title: piece.title, type: piece.type, numbered: numberedText(piece.doc), library: items, earlier },
      seen: snapshot(blocksOf(piece.doc)),
    };
  }

  private async run(job: Job, i: JobInput, signal: AbortSignal): Promise<unknown> {
    const s = this.studio;
    const settings = s.getSettings();
    const live = () => {
      if (signal.aborted) throw new Error("That was stopped.");
    };
    switch (i.kind) {
      case "review": {
        const { p, seen } = await this.context(i.pieceId, i.desk === "evidence" || i.desk === "fairness" ? "" : null);
        const out = await this.claude.ask("review", reviewTask(i.desk as Desk, p, settings), signal, i.desk === "argument");
        live();
        // The piece may have changed while Claude was reading.
        const blocks = blocksOf((await s.getPiece(i.pieceId)).doc);
        const map = follow(seen, blocks);
        for (const f of out.findings) {
          f.block = map[f.block] ?? -1;
          if (f.joins_to !== null) f.joins_to = map[f.joins_to] ?? -1;
        }
        const { kept, dropped } = checkFindings(i.desk as Desk, out, blocks, new Set(s.listSaved().map((x) => x.id)));
        return {
          reviewId: await s.addReview(
            i.pieceId,
            { kind: i.desk as Desk, blocks: snapshot(blocks), summary: out.summary, dropped },
            kept,
          ),
          findings: kept.length,
          dropped,
        };
      }
      case "report": {
        const { p } = await this.context(i.pieceId, null);
        const out = await this.claude.ask("report", reportTask(p, settings), signal, DEEP.includes("report"));
        live();
        const names = CATEGORIES.map((c) => c.name);
        const ratings = out.ratings.filter(
          (r, n, a) => names.includes(r.category) && a.findIndex((x) => x.category === r.category) === n,
        );
        return {
          reviewId: await s.addReview(i.pieceId, { kind: "report", headline: out.headline, summary: out.summary, ratings }),
        };
      }
      case "letter": {
        const { p, seen } = await this.context(i.pieceId, null);
        const letter = await this.claude.ask("letter", letterTask(p, settings), signal, DEEP.includes("letter"));
        live();
        return { reviewId: await s.addReview(i.pieceId, { kind: "letter", blocks: seen, letter }) };
      }
      case "alternative": {
        const blocks = blocksOf((await s.getPiece(i.pieceId)).doc);
        const { finding, blocks: then } = await s.findingWithBlocks(i.findingId);
        const [f] = placed([finding], then, blocks);
        const a = f.quote ? findQuote(blocks, f.block, f.quote) : null;
        const { text } = await this.claude.ask(
          "alternative",
          alternativeTask(
            { passage: blocks[a?.block ?? f.block]?.text ?? f.quote, current: f.text, why: f.why, request: i.request },
            settings,
          ),
          signal,
        );
        live();
        if (!text.trim()) throw new Error("Claude didn’t offer a version.");
        await s.addAlternative(i.findingId, { label: "Yours", text: text.trim() });
        return { text: text.trim() };
      }
      case "sources": {
        const { p } = await this.context(i.pieceId, i.claim);
        const task = sourcesTask(i.claim, p);
        const web = this.claude.web;
        const out = await this.claude.ask(
          "sources",
          web
            ? task
            : {
                ...task,
                web: false,
                user: `${task.user}\n\nYou can’t search the web here. Use only the library, and give a saved_id for every pick.`,
              },
          signal,
        );
        live();
        const ids = new Set(s.listSaved().map((x) => x.id));
        const picks: SourcePick[] = out.picks.flatMap(({ saved_id, ...x }) => {
          const savedId = saved_id && ids.has(saved_id) ? saved_id : null;
          const url = safeUrl(x.url);
          return savedId || (web && url) ? [{ ...x, url: url ?? "", savedId }] : [];
        });
        return { claim: i.claim, verdict: out.verdict, note: out.note, picks };
      }
      case "research": {
        const out = await this.claude.ask("research", researchTask(i.question), signal);
        live();
        const sources = out.sources.flatMap((x) => (safeUrl(x.url) ? [{ ...x, url: safeUrl(x.url)! }] : []));
        await s.keepResearch({ ...s.findResearch(job.id), brief: out.brief, sources, error: null });
        return { sources: sources.length };
      }
    }
  }

  research(id: string): ResearchRun {
    const r = this.studio.findResearch(id);
    const job = this.jobs.get(r.jobId);
    const saved = this.studio.listSaved();
    return {
      id: r.id,
      question: r.question,
      status: job?.status === "running" ? "running" : r.error ? "error" : r.brief.length ? "done" : (job?.status ?? "error"),
      error: r.error ?? (!job && !r.brief.length ? "The app was closed before this finished. Ask again." : null),
      jobId: r.jobId,
      brief: r.brief,
      sources: r.sources.map((x) => ({ ...x, savedId: saved.find((y) => y.url && y.url === x.url)?.id ?? null })),
      createdAt: r.createdAt,
    };
  }
}
