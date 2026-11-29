export class ApiError extends Error {
  constructor(
    message: string,
    public status: number,
    public data?: unknown,
  ) {
    super(message);
  }
}

/** Calls this app's server. A lapsed sign-in goes to the sign-in page and comes back here afterwards. */
export async function api<T = unknown>(
  path: string,
  opts: { method?: string; body?: unknown; form?: FormData; keepalive?: boolean } = {},
): Promise<T> {
  let res: Response;
  try {
    res = await fetch(path, {
      method: opts.method ?? (opts.body || opts.form ? "POST" : "GET"),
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
