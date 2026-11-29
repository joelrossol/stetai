import { z } from "zod";
import { body, HttpError, toResponse } from "@/lib/server/http";
import { failJob, finishJob, getJob } from "@/lib/server/jobs";
import { now } from "@/lib/server/db";
import { touchBridge } from "@/lib/server/settings";
import { checkToken } from "@/lib/server/tokens";

const schema = z.union([
  z.object({ result: z.unknown() }).refine((v) => v.result !== undefined),
  z.object({ error: z.string().max(500) }),
  z.object({ alive: z.literal(true) }),
]);

/** The bridge hands in a result, reports a problem, or says it's still working. */
export async function POST(req: Request, ctx: { params: Promise<{ id: string }> }): Promise<Response> {
  try {
    if (!(await checkToken(req, ["bridge"]))) throw new HttpError(401, "That token isn’t valid.");
    const { id } = await ctx.params;
    await touchBridge(now());
    const job = await getJob(id);
    if (job.runner !== "bridge") throw new HttpError(409, "That request belongs to another connection.");
    const b = await body(req, schema);
    if ("alive" in b) return Response.json({ status: job.status });
    if ("error" in b) {
      await failJob(id, b.error);
      return Response.json({ status: "error" });
    }
    return Response.json({ status: (await finishJob(id, b.result)).status });
  } catch (e) {
    return toResponse(e);
  }
}
