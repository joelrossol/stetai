/** Reads an environment variable, ignoring stray spaces and quotes from pasting into dashboards. */
export const env = (name: string): string =>
  (process.env[name] ?? "")
    .trim()
    .replace(/^(["'])(.*)\1$/, "$2")
    .trim();

/**
 * Finds the database: TURSO_DATABASE_URL or DATABASE_URL first, then any variable holding a libsql:// address,
 * which covers the prefixes Vercel's Marketplace can add.
 */
export function databaseEnv(): { url: string; token?: string } | null {
  for (const [u, t] of [
    ["TURSO_DATABASE_URL", "TURSO_AUTH_TOKEN"],
    ["DATABASE_URL", "DATABASE_AUTH_TOKEN"],
  ])
    if (env(u)) return { url: env(u), token: env(t) || env("TURSO_AUTH_TOKEN") || undefined };
  const key = Object.keys(process.env).find((k) => /URL$/i.test(k) && env(k).startsWith("libsql://"));
  if (!key) return null;
  const prefix = key.replace(/(TURSO_)?(DATABASE_)?URL$/i, "");
  const token = ["TURSO_AUTH_TOKEN", "DATABASE_AUTH_TOKEN", "AUTH_TOKEN", "TOKEN"].map((s) => prefix + s).find((k) => env(k));
  return { url: env(key), token: token ? env(token) : undefined };
}

export const onVercel = (): boolean => Boolean(process.env.VERCEL);
export const isProduction = (): boolean => process.env.NODE_ENV === "production";

/** What still needs setting up before a deployed copy will open. Names only, never values. */
export function setupProblems(): string[] {
  const out: string[] = [];
  const hash = env("AUTH_PASSWORD_HASH");
  if (!hash) out.push("AUTH_PASSWORD_HASH is missing.");
  else if (!/^scrypt:\d+:\d+:\d+:[\w-]+:[\w-]+$/.test(hash))
    out.push("AUTH_PASSWORD_HASH isn’t a password hash. Paste the value `npm run setup` made, not your password.");
  if (!env("AUTH_SECRET")) out.push("AUTH_SECRET is missing.");
  else if (env("AUTH_SECRET").length < 32) out.push("AUTH_SECRET is too short. It needs at least 32 characters.");
  if (onVercel() && !databaseEnv()) out.push("No database is connected. Add Turso from the Vercel Marketplace.");
  return out;
}

const signInTouched = () => Boolean(env("AUTH_PASSWORD_HASH") || env("AUTH_SECRET"));

/** On your own computer with no sign-in set up, the app opens without one. Deployed copies never do. */
export const signInRequired = (): boolean => isProduction() || signInTouched();
