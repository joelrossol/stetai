import "server-only";
import { z } from "zod";
import { CATEGORIES, DESK_KEYS, DESKS, type Desk } from "@/lib/catalog";
import {
  alternativeTask,
  letterTask,
  reportTask,
  researchTask,
  reviewTask,
  sourcesTask,
  type PieceContext,
  type Task,
} from "@/lib/claude/prompts";
import { OUT } from "@/lib/claude/schemas";
import { checkFindings } from "@/lib/claude/validate";
import { findQuote } from "@/lib/doc/anchor";
import { follow, placed, snapshot } from "@/lib/doc/follow";
import { blocksOf, docText } from "@/lib/doc/model";
import { safeUrl } from "@/lib/url";
import type { Job, JobKind, JobStatus, ResearchRun, ResearchSource, SourcePick } from "@/lib/types";
import { all, newId, now, one, run, type Row } from "./db";
import { HttpError } from "./http";
import { getPiece, listPieces, numberedText, saveVersion } from "./pieces";
import { addAlternative, addReview, getFinding, reviewBlocks } from "./reviews";
import { getSaved, listSaved } from "./saved";
import { matchSaved } from "./search";
import { claudeStatus, getSettings } from "./settings";

const str = (v: unknown) => String(v ?? "");
const LEASE_MS = 12 * 60_000;

const toJob = (r: Row): Job => ({
  id: str(r.id),
  kind: str(r.kind) as JobKind,
  pieceId: r.piece_id ? str(r.piece_id) : null,
  input: JSON.parse(str(r.input)) as Record<string, unknown>,
  status: str(r.status) as JobStatus,
  runner: r.runner ? str(r.runner) : null,
  error: r.error ? str(r.error) : null,
  output: r.output ? JSON.parse(str(r.output)) : null,
  createdAt: str(r.created_at),
});

export const jobSchema = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("review"), pieceId: z.string(), desk: z.enum(DESK_KEYS as [Desk, ...Desk[]]) }),
  z.object({ kind: z.literal("report"), pieceId: z.string() }),
  z.object({ kind: z.literal("letter"), pieceId: z.string() }),
  z.object({
    kind: z.literal("alternative"),
    pieceId: z.string(),
    findingId: z.string(),
    request: z.string().trim().min(1).max(600),
  }),
  z.object({ kind: z.literal("sources"), pieceId: z.string(), claim: z.string().trim().min(3).max(2000) }),
  z.object({ kind: z.literal("research"), question: z.string().trim().min(3).max(1000) }),
]);
export type JobInput = z.infer<typeof jobSchema>;

/** Work whose runner stopped answering is put back for another try rather than waiting forever. */
async function releaseStale(): Promise<void> {
  await run(
    "UPDATE jobs SET status = CASE WHEN runner = 'api' THEN 'error' ELSE 'queued' END, error = CASE WHEN runner = 'api' THEN 'Claude took too long. Try again.' ELSE NULL END, updated_at = ? WHERE status = 'running' AND lease_until < ?",
    [now(), now()],
  );
}

export async function activeJobs(): Promise<Job[]> {
  await releaseStale();
  return (await all("SELECT * FROM jobs WHERE status IN ('queued', 'running') ORDER BY created_at")).map(toJob);
}

export async function getJob(id: string): Promise<Job> {
  await releaseStale();
  const r = await one("SELECT * FROM jobs WHERE id = ?", [id]);
  if (!r) throw new HttpError(404, "That request doesn’t exist.");
  return toJob(r);
}

export async function createJob(input: JobInput): Promise<Job> {
  const pieceId = "pieceId" in input ? input.pieceId : null;
  if (pieceId) {
    const p = await getPiece(pieceId);
    if (!docText(p.doc).trim()) throw new HttpError(400, "Write something first.");
  }
  // Asking twice for the same thing returns the request that's already waiting.
  const same = (await activeJobs()).find((j) => JSON.stringify(j.input) === JSON.stringify(input));
  if (same) return same;
  if (pieceId && (input.kind === "review" || input.kind === "report"))
    await saveVersion(
      pieceId,
      input.kind === "review" ? `Before the ${DESKS[input.desk].name} review` : "Before the full report",
    );
  const id = newId();
  const { mode } = await claudeStatus();
  await run(
    "INSERT INTO jobs (id, kind, piece_id, input, status, runner, created_at, updated_at) VALUES (?, ?, ?, ?, 'queued', ?, ?, ?)",
    [id, input.kind, pieceId, JSON.stringify(input), mode, now(), now()],
  );
  if (input.kind === "research")
    await run("INSERT INTO research (id, question, job_id, created_at) VALUES (?, ?, ?, ?)", [
      newId(),
      input.question,
      id,
      now(),
    ]);
  return getJob(id);
}

export async function cancelJob(id: string): Promise<void> {
  await run("UPDATE jobs SET status = 'canceled', updated_at = ? WHERE id = ? AND status IN ('queued', 'running')", [now(), id]);
}

/** Hands out the oldest waiting request. Two runners can never take the same one. */
export async function claimNext(runner: string): Promise<Job | null> {
  await releaseStale();
  for (const r of await all(
    "SELECT id FROM jobs WHERE status = 'queued' ORDER BY CASE kind WHEN 'alternative' THEN 0 ELSE 1 END, created_at LIMIT 5",
  )) {
    const job = await claim(str(r.id), runner);
    if (job) return job;
  }
  return null;
}

export async function claim(id: string, runner: string): Promise<Job | null> {
  const n = await run(
    "UPDATE jobs SET status = 'running', runner = ?, lease_until = ?, updated_at = ? WHERE id = ? AND status = 'queued'",
    [runner, new Date(Date.now() + LEASE_MS).toISOString(), now(), id],
  );
  return n ? getJob(id) : null;
}

async function pieceContext(pieceId: string, needLibrary: boolean, query: string): Promise<PieceContext> {
  const p = await getPiece(pieceId);
  const library: PieceContext["library"] = [];
  if (needLibrary)
    for (const h of await matchSaved(query || docText(p.doc), 10)) {
      const s = await getSaved(h.ref);
      library.push({
        id: s.id,
        title: s.title,
        source: `${s.source} ${s.url}`.trim(),
        text: [...s.highlights.map((x) => `"${x.text}"`), s.text.slice(0, 900)].filter(Boolean).join("\n"),
      });
    }
  const earlier = (await listPieces())
    .filter((x) => x.id !== pieceId && x.status === "Published" && !x.deletedAt)
    .slice(0, 30)
    .map((x) => ({ title: x.title, excerpt: x.excerpt }));
  return { title: p.title, type: p.type, numbered: numberedText(p.doc), library, earlier };
}

/** Keeps a record of what Claude is about to read. The piece may change before the answer comes back. */
async function remember(job: Job, pieceId: string): Promise<void> {
  const { doc } = await getPiece(pieceId);
  await run("UPDATE jobs SET seen = ? WHERE id = ?", [JSON.stringify(snapshot(blocksOf(doc))), job.id]);
}

async function seenBlocks(job: Job): Promise<string[]> {
  const r = await one("SELECT seen FROM jobs WHERE id = ?", [job.id]);
  return r?.seen ? (JSON.parse(str(r.seen)) as string[]) : [];
}

/** Writes the instructions for a request, using the piece as it is right now. */
export async function buildTask(job: Job): Promise<Task> {
  const settings = await getSettings();
  const i = job.input as JobInput;
  switch (i.kind) {
    case "review": {
      await remember(job, i.pieceId);
      return reviewTask(i.desk, await pieceContext(i.pieceId, i.desk === "evidence" || i.desk === "fairness", ""), settings);
    }
    case "report":
      return reportTask(await pieceContext(i.pieceId, false, ""), settings);
    case "letter":
      await remember(job, i.pieceId);
      return letterTask(await pieceContext(i.pieceId, false, ""), settings);
    case "sources":
      return sourcesTask(i.claim, await pieceContext(i.pieceId, true, i.claim));
    case "research":
      return researchTask(i.question);
    case "alternative": {
      const p = await getPiece(i.pieceId);
      const blocks = blocksOf(p.doc);
      const saved = await getFinding(i.findingId);
      const [f] = placed([saved], await reviewBlocks(saved.reviewId), blocks);
      const a = f.quote ? findQuote(blocks, f.block, f.quote) : null;
      return alternativeTask(
        { passage: blocks[a?.block ?? f.block]?.text ?? f.quote, current: f.text, why: f.why, request: i.request },
        settings,
      );
    }
  }
}

async function apply(job: Job, raw: unknown): Promise<unknown> {
  const i = job.input as JobInput;
  switch (i.kind) {
    case "review": {
      const out = OUT.review.parse(raw);
      const p = await getPiece(i.pieceId);
      const ids = new Set((await listSaved()).map((s) => s.id));
      const blocks = blocksOf(p.doc);
      const seen = await seenBlocks(job);
      if (seen.length) {
        const map = follow(seen, blocks);
        for (const f of out.findings) {
          f.block = map[f.block] ?? -1;
          if (f.joins_to !== null) f.joins_to = map[f.joins_to] ?? -1;
        }
      }
      const { kept, dropped } = checkFindings(i.desk, out, blocks, ids);
      const reviewId = await addReview(
        i.pieceId,
        { kind: i.desk, blocks: snapshot(blocks), summary: out.summary, dropped },
        kept,
      );
      return { reviewId, findings: kept.length, dropped };
    }
    case "report": {
      const out = OUT.report.parse(raw);
      const names = CATEGORIES.map((c) => c.name);
      const ratings = out.ratings.filter(
        (r, n, a) => names.includes(r.category) && a.findIndex((x) => x.category === r.category) === n,
      );
      return { reviewId: await addReview(i.pieceId, { kind: "report", headline: out.headline, summary: out.summary, ratings }) };
    }
    case "letter":
      return {
        reviewId: await addReview(i.pieceId, { kind: "letter", blocks: await seenBlocks(job), letter: OUT.letter.parse(raw) }),
      };
    case "alternative": {
      const { text } = OUT.alternative.parse(raw);
      if (!text.trim()) throw new Error("Claude didn’t offer a version.");
      await addAlternative(i.findingId, { label: "Yours", text: text.trim() });
      return { text: text.trim() };
    }
    case "sources": {
      const out = OUT.sources.parse(raw);
      const ids = new Set((await listSaved()).map((s) => s.id));
      const picks: SourcePick[] = out.picks.flatMap(({ saved_id, ...p }) => {
        const savedId = saved_id && ids.has(saved_id) ? saved_id : null;
        const url = safeUrl(p.url);
        return url || savedId ? [{ ...p, url: url ?? "", savedId }] : [];
      });
      return { claim: i.claim, verdict: out.verdict, note: out.note, picks };
    }
    case "research": {
      const out = OUT.research.parse(raw);
      const sources = out.sources.flatMap((s) => (safeUrl(s.url) ? [{ ...s, url: safeUrl(s.url)! }] : []));
      await run("UPDATE research SET brief = ?, sources = ? WHERE job_id = ?", [
        JSON.stringify(out.brief),
        JSON.stringify(sources),
        job.id,
      ]);
      return { sources: sources.length };
    }
  }
}

/** Records a result. A request that was canceled or already finished is left alone. */
export async function finishJob(id: string, raw: unknown): Promise<Job> {
  const job = await getJob(id);
  if (job.status !== "running" && job.status !== "queued")
    throw new HttpError(409, "That request is already finished or was canceled.");
  let output: unknown;
  try {
    output = await apply(job, raw);
  } catch (e) {
    if (e instanceof z.ZodError)
      throw new HttpError(422, `The result wasn’t in the expected form: ${e.issues[0]?.path.join(".")}: ${e.issues[0]?.message}`);
    throw e;
  }
  await run(
    "UPDATE jobs SET status = 'done', output = ?, error = NULL, updated_at = ? WHERE id = ? AND status IN ('queued', 'running')",
    [JSON.stringify(output), now(), id],
  );
  return getJob(id);
}

export async function failJob(id: string, message: string): Promise<void> {
  await run("UPDATE jobs SET status = 'error', error = ?, updated_at = ? WHERE id = ? AND status IN ('queued', 'running')", [
    message.slice(0, 500),
    now(),
    id,
  ]);
}

/* ---------- research ---------- */

export async function listResearch(): Promise<{ id: string; question: string; createdAt: string }[]> {
  return (await all("SELECT id, question, created_at FROM research ORDER BY created_at DESC LIMIT 100")).map((r) => ({
    id: str(r.id),
    question: str(r.question),
    createdAt: str(r.created_at),
  }));
}

export async function getResearch(id: string): Promise<ResearchRun> {
  const r = await one("SELECT * FROM research WHERE id = ? OR job_id = ?", [id, id]);
  if (!r) throw new HttpError(404, "That research doesn’t exist.");
  const job = await one("SELECT status, error FROM jobs WHERE id = ?", [str(r.job_id)]);
  const saved = await listSaved();
  const sources = (JSON.parse(str(r.sources)) as ResearchSource[]).map((s) => ({
    ...s,
    savedId: saved.find((x) => x.url && x.url === s.url)?.id ?? null,
  }));
  return {
    id: str(r.id),
    question: str(r.question),
    status: (job ? str(job.status) : "done") as JobStatus,
    error: job?.error ? str(job.error) : null,
    jobId: str(r.job_id),
    brief: JSON.parse(str(r.brief)) as string[],
    sources,
    createdAt: str(r.created_at),
  };
}

export async function deleteResearch(id: string): Promise<void> {
  const r = await getResearch(id);
  await cancelJob(r.jobId);
  await run("DELETE FROM research WHERE id = ?", [r.id]);
}
