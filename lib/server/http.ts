import "server-only";
import { cookies } from "next/headers";
import { ZodError } from "zod";
import { signInRequired } from "./env";
import { decodeSession, SESSION_COOKIE } from "./session";

export class HttpError extends Error {
  constructor(
    public status: number,
    message: string,
    public data?: unknown,
  ) {
    super(message);
  }
}

export async function isOwner(): Promise<boolean> {
  if (!signInRequired()) return true;
  return decodeSession((await cookies()).get(SESSION_COOKIE)?.value) !== null;
}

/** A browser request that changes something must come from this site, not from a page elsewhere. */
function sameOrigin(req: Request): boolean {
  if (req.method === "GET" || req.method === "HEAD") return true;
  const site = req.headers.get("sec-fetch-site");
  if (site) return site === "same-origin" || site === "none";
  const origin = req.headers.get("origin");
  return !origin || new URL(origin).host === req.headers.get("host");
}

export function toResponse(e: unknown): Response {
  if (e instanceof HttpError)
    return Response.json({ error: e.message, ...(e.data ? { data: e.data } : {}) }, { status: e.status });
  if (e instanceof ZodError)
    return Response.json(
      { error: e.issues[0] ? `${e.issues[0].path.join(".") || "Request"}: ${e.issues[0].message}` : "Bad request" },
      { status: 400 },
    );
  console.error(e);
  return Response.json({ error: "Something went wrong on the server." }, { status: 500 });
}

type Ctx = { params: Promise<Record<string, string>> };

/** Wraps a route that only the signed-in owner may use. */
export function owner(fn: (req: Request, params: Record<string, string>) => Promise<unknown>) {
  return async (req: Request, ctx: Ctx): Promise<Response> => {
    try {
      if (!(await isOwner())) throw new HttpError(401, "Sign in again to continue.");
      if (!sameOrigin(req)) throw new HttpError(403, "That request came from another site.");
      const out = await fn(req, await ctx.params);
      return out instanceof Response ? out : Response.json(out ?? { ok: true });
    } catch (e) {
      return toResponse(e);
    }
  };
}

export async function body<T>(req: Request, schema: { parse: (v: unknown) => T }): Promise<T> {
  let raw: unknown;
  try {
    raw = await req.json();
  } catch {
    throw new HttpError(400, "That request wasn’t valid.");
  }
  return schema.parse(raw);
}
