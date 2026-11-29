import { NextResponse, type NextRequest } from "next/server";
import { setupProblems, signInRequired } from "@/lib/server/env";
import { cookieOptions, decodeSession, encodeSession, RENEW_AFTER_MS, SESSION_COOKIE } from "@/lib/server/session";

/** These check their own credentials (tokens or OAuth), or must be readable before sign-in. */
const OPEN = [
  /^\/login$/,
  /^\/setup$/,
  /^\/robots\.txt$/,
  /^\/manifest\.webmanifest$/,
  /^\/icon/,
  /^\/apple-icon/,
  /^\/\.well-known\//,
  /^\/api\/mcp$/,
  /^\/api\/capture$/,
  /^\/api\/bridge(\/|$)/,
  /^\/api\/oauth\//,
];

/** First line of defense. Every page and route checks again before it reads or writes anything. */
export function proxy(req: NextRequest) {
  const { pathname, search } = req.nextUrl;
  if (!signInRequired()) {
    // With no sign-in set up, only this computer may use the app, and other sites open in its browser may not call it.
    const local = /^(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/.test(req.headers.get("host") ?? "");
    const site = req.headers.get("sec-fetch-site");
    if (!local || (pathname.startsWith("/api/") && site === "cross-site" && !/^\/api\/(capture|bridge)(\/|$)/.test(pathname)))
      return NextResponse.json({ error: "Set up a sign-in first." }, { status: 403 });
    return NextResponse.next();
  }
  if (setupProblems().length) {
    if (pathname === "/setup") return NextResponse.next();
    if (pathname.startsWith("/api/") || pathname.startsWith("/.well-known/"))
      return NextResponse.json({ error: "Stet isn’t set up yet." }, { status: 503 });
    return NextResponse.redirect(new URL("/setup", req.url));
  }
  if (OPEN.some((r) => r.test(pathname))) return NextResponse.next();

  const session = decodeSession(req.cookies.get(SESSION_COOKIE)?.value);
  if (!session) {
    if (pathname.startsWith("/api/")) return NextResponse.json({ error: "Sign in again to continue." }, { status: 401 });
    const url = new URL("/login", req.url);
    if (pathname !== "/") url.searchParams.set("next", pathname + search);
    return NextResponse.redirect(url);
  }
  const res = NextResponse.next();
  const now = Date.now();
  if (now - session.seen > RENEW_AFTER_MS)
    res.cookies.set(SESSION_COOKIE, encodeSession({ ...session, seen: now }), cookieOptions);
  return res;
}

export const config = { matcher: ["/((?!_next/static|_next/image|favicon.ico).*)"] };
