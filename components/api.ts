import { ApiError } from "@/lib/local/errors";
import { local } from "./local";

export { ApiError };

interface Options {
  method?: string;
  body?: unknown;
  form?: FormData;
  keepalive?: boolean;
}
const methodOf = (o: Options) => o.method ?? (o.body || o.form ? "POST" : "GET");

/** Asks whichever studio is on screen: the demo in this window, or the real one on the server. */
export async function api<T = unknown>(path: string, opts: Options = {}): Promise<T> {
  const demo = local();
  if (!demo) return server<T>(path, opts);
  try {
    return (await demo.answer(methodOf(opts), path, (opts.body ?? {}) as Record<string, unknown>)) as T;
  } catch (e) {
    if (e instanceof ApiError) throw e;
    throw new ApiError(e instanceof Error ? e.message : "Something went wrong.", 0);
  }
}

/** Calls this app's server. A lapsed sign-in goes to the sign-in page and comes back here afterwards. */
export async function server<T = unknown>(path: string, opts: Options = {}): Promise<T> {
  let res: Response;
  try {
    res = await fetch(path, {
      method: methodOf(opts),
      headers: opts.body ? { "Content-Type": "application/json" } : undefined,
      body: opts.form ?? (opts.body ? JSON.stringify(opts.body) : undefined),
      keepalive: opts.keepalive,
    });
  } catch {
    throw new ApiError("Can’t reach Stet. Check your connection.", 0);
  }
  if (res.status === 401) {
    // A full page load on purpose: the sign-in page lives outside this one.
    // eslint-disable-next-line @next/next/no-location-assign-relative-destination
    window.location.href = `/login?next=${encodeURIComponent(window.location.pathname)}`;
    throw new ApiError("Sign in again to continue.", 401);
  }
  const data = (await res.json().catch(() => null)) as { error?: string; data?: unknown } | null;
  if (!res.ok) throw new ApiError(data?.error ?? "Something went wrong.", res.status, data?.data);
  return data as T;
}
