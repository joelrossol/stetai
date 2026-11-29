/**
 * Signed session cookie (HMAC-SHA256 with AUTH_SECRET). Nothing is stored on the server.
 * Sessions end after 7 days without use, or 30 days at most.
 */
import { createHmac, createHash, randomBytes, scryptSync, timingSafeEqual } from "node:crypto";
import { env } from "./env";

export const SESSION_COOKIE = "stet_session";
const IDLE_MS = 7 * 864e5;
const MAX_MS = 30 * 864e5;
export const RENEW_AFTER_MS = 36e5;

export interface Session {
  iat: number;
  seen: number;
  /** Ties the session to the current password, so changing it signs everyone out. */
  pw: string;
}

const key = (): string | null => (env("AUTH_SECRET").length >= 32 ? env("AUTH_SECRET") : null);
const sign = (data: string, k: string) => createHmac("sha256", k).update(data).digest("base64url");
const passwordTag = () => createHash("sha256").update(env("AUTH_PASSWORD_HASH")).digest("base64url").slice(0, 12);

export function safeEqual(a: string, b: string): boolean {
  const x = Buffer.from(a);
  const y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
}

export function newSession(now = Date.now()): Session {
  return { iat: now, seen: now, pw: passwordTag() };
}

export function encodeSession(s: Session): string {
  const k = key();
  if (!k) throw new Error("AUTH_SECRET is missing");
  const body = Buffer.from(JSON.stringify(s)).toString("base64url");
  return `${body}.${sign(body, k)}`;
}

export function decodeSession(token: string | undefined, now = Date.now()): Session | null {
  const k = key();
  if (!token || !k) return null;
  const [body, sig] = token.split(".");
  if (!body || !sig || !safeEqual(sig, sign(body, k))) return null;
  try {
    const s = JSON.parse(Buffer.from(body, "base64url").toString()) as Session;
    if (s.pw !== passwordTag() || now - s.seen > IDLE_MS || now - s.iat > MAX_MS) return null;
    return s;
  } catch {
    return null;
  }
}

export const cookieOptions = {
  httpOnly: true,
  secure: process.env.NODE_ENV === "production",
  sameSite: "lax" as const,
  path: "/",
  maxAge: MAX_MS / 1000,
};

// Format: scrypt:N:r:p:salt:hash (base64url). No "$", so .env files don't try to expand it.
export function hashPassword(password: string): string {
  const salt = randomBytes(16);
  const hash = scryptSync(password, salt, 64, { N: 16384, r: 8, p: 1 });
  return ["scrypt", 16384, 8, 1, salt.toString("base64url"), hash.toString("base64url")].join(":");
}

export function verifyPassword(password: string, stored: string): boolean {
  const parts = stored.split(":");
  if (parts.length !== 6 || parts[0] !== "scrypt") return false;
  const expected = Buffer.from(parts[5], "base64url");
  const actual = scryptSync(password, Buffer.from(parts[4], "base64url"), expected.length, {
    N: Number(parts[1]),
    r: Number(parts[2]),
    p: Number(parts[3]),
  });
  return timingSafeEqual(actual, expected);
}
