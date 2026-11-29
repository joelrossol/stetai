import "server-only";
import Anthropic from "@anthropic-ai/sdk";
import { env } from "@/lib/server/env";
import { buildTask, claim, failJob, finishJob } from "@/lib/server/jobs";
import { model } from "@/lib/server/settings";
import { parseLoose } from "./validate";

/** Turns SDK errors into something worth showing a person. */
function explain(e: unknown): string {
  if (e instanceof Anthropic.AuthenticationError) return "The API key wasn’t accepted. Check ANTHROPIC_API_KEY.";
  if (e instanceof Anthropic.PermissionDeniedError) return "This API key can’t use that model.";
  if (e instanceof Anthropic.NotFoundError) return "That model isn’t available. Check STET_MODEL.";
  if (e instanceof Anthropic.RateLimitError) return "Claude is busy or your limit is reached. Try again in a minute.";
  if (e instanceof Anthropic.BadRequestError)
    return /credit balance/i.test(e.message) ? "Your Claude API credits have run out." : "Claude didn’t accept the request.";
  if (e instanceof Anthropic.APIConnectionError) return "Couldn’t reach Claude. Try again.";
  if (e instanceof Anthropic.APIError) return "Claude had a problem. Try again.";
  return e instanceof Error ? e.message : "Something went wrong.";
}

async function ask(task: Awaited<ReturnType<typeof buildTask>>): Promise<string> {
  const client = new Anthropic({ apiKey: env("ANTHROPIC_API_KEY") });
  const messages: Anthropic.Beta.BetaMessageParam[] = [
    {
      role: "user",
      content: task.web
        ? `${task.user}\n\nWhen you have finished, reply with only one JSON object that matches this schema:\n${JSON.stringify(task.schema)}`
        : task.user,
    },
  ];
  // A long search can pause partway. Sending the turn back lets it carry on.
  for (let turn = 0; turn < 6; turn++) {
    const stream = client.beta.messages.stream({
      model: model(),
      max_tokens: 32_000,
      system: task.system,
      messages,
      betas: ["server-side-fallback-2026-07-01"],
      fallbacks: "default",
      output_config: task.web ? { effort: "medium" } : { effort: "medium", format: { type: "json_schema", schema: task.schema } },
      ...(task.web
        ? {
            tools: [
              { type: "web_search_20260209" as const, name: "web_search" as const, max_uses: 8 },
              { type: "web_fetch_20260209" as const, name: "web_fetch" as const, max_uses: 10 },
            ],
          }
        : {}),
    });
    const msg = await stream.finalMessage();
    if (msg.stop_reason === "refusal") throw new Error("Claude declined this request.");
    if (msg.stop_reason === "max_tokens") throw new Error("The answer was too long to finish. Try a shorter piece.");
    if (msg.stop_reason === "pause_turn") {
      messages.push({ role: "assistant", content: msg.content as Anthropic.Beta.BetaContentBlockParam[] });
      continue;
    }
    return msg.content.flatMap((b) => (b.type === "text" ? [b.text] : [])).join("");
  }
  throw new Error("The search took too many steps. Try a narrower question.");
}

export async function runWithApi(jobId: string): Promise<void> {
  const job = await claim(jobId, "api");
  if (!job) return;
  try {
    await finishJob(jobId, parseLoose(await ask(await buildTask(job))));
  } catch (e) {
    console.error("[api]", e instanceof Error ? e.message : e);
    await failJob(jobId, explain(e));
  }
}
