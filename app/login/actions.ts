"use server";

import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { batch, now, one, run } from "@/lib/server/db";
import { env } from "@/lib/server/env";
import { cookieOptions, encodeSession, newSession, SESSION_COOKIE, verifyPassword } from "@/lib/server/session";

const WINDOW_MS = 15 * 60_000;
const MAX_TRIES = 8;

export async function signIn(_prev: string | null, form: FormData): Promise<string | null> {
  const ip = ((await headers()).get("x-forwarded-for") ?? "local").split(",")[0].trim();
  const since = new Date(Date.now() - WINDOW_MS).toISOString();
  const tries = await one("SELECT COUNT(*) AS n FROM attempts WHERE ip = ? AND at > ?", [ip, since]);
  if (Number(tries?.n ?? 0) >= MAX_TRIES) return "Too many tries. Wait 15 minutes and try again.";
  const password = String(form.get("password") ?? "");
  if (password.length > 500 || !verifyPassword(password, env("AUTH_PASSWORD_HASH"))) {
    await batch([
      { sql: "DELETE FROM attempts WHERE at < ?", args: [since] },
      { sql: "INSERT INTO attempts (ip, at) VALUES (?, ?)", args: [ip, now()] },
    ]);
    return "That password isn’t right.";
  }
  await run("DELETE FROM attempts WHERE ip = ?", [ip]);
  (await cookies()).set(SESSION_COOKIE, encodeSession(newSession()), cookieOptions);
  const next = String(form.get("next") ?? "/");
  redirect(next.startsWith("/") && !next.startsWith("//") && !next.startsWith("/\\") ? next : "/");
}

export async function signOut(): Promise<void> {
  (await cookies()).delete(SESSION_COOKIE);
  redirect("/login");
}
