import { after } from "next/server";
import { runWithApi } from "@/lib/claude/api";
import { body, owner } from "@/lib/server/http";
import { activeJobs, createJob, jobSchema } from "@/lib/server/jobs";
import { claudeStatus } from "@/lib/server/settings";

/** Reviews keep running after the answer is sent, so this route may take as long as Vercel allows on every plan. */
export const maxDuration = 300;

export const GET = owner(async () => ({ jobs: await activeJobs(), claude: await claudeStatus() }));

export const POST = owner(async (req) => {
  const job = await createJob(await body(req, jobSchema));
  if (job.status === "queued" && job.runner === "api") after(() => runWithApi(job.id));
  return job;
});
