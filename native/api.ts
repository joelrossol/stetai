import { ApiError } from "@/lib/local/errors";
import { answer } from "@/lib/local/routes";
import { current } from "./current";

export { ApiError };

/** Stands in for the web version's server calls. */
export async function api<T = unknown>(
  path: string,
  opts: { method?: string; body?: unknown; form?: FormData; keepalive?: boolean } = {},
): Promise<T> {
  try {
    return (await answer(
      current(),
      opts.method ?? (opts.body ? "POST" : "GET"),
      path,
      (opts.body ?? {}) as Record<string, unknown>,
    )) as T;
  } catch (e) {
    if (e instanceof ApiError) throw e;
    throw new ApiError(e instanceof Error ? e.message : "Something went wrong.", 0);
  }
}
