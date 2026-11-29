import { now } from "@/lib/server/db";
import { HttpError, toResponse } from "@/lib/server/http";
import { buildTask, claimNext, failJob } from "@/lib/server/jobs";
import { touchBridge } from "@/lib/server/settings";
import { checkToken } from "@/lib/server/tokens";

/** The bridge asks here for its next request. Asking is also how the app knows the bridge is running. */
export async function POST(req: Request): Promise<Response> {
  try {
    if (!(await checkToken(req, ["bridge"]))) throw new HttpError(401, "That token isn’t valid.");
    await touchBridge(now());
    const job = await claimNext("bridge");
    if (!job) return Response.json({ job: null });
    try {
      return Response.json({ job: { id: job.id, kind: job.kind }, task: await buildTask(job) });
    } catch (e) {
      await failJob(job.id, e instanceof Error ? e.message : "The request couldn’t be prepared.");
      throw e;
    }
  } catch (e) {
    return toResponse(e);
  }
}
