import "server-only";
import { createHash, randomBytes } from "node:crypto";
import { all, newId, now, one, run } from "./db";

/**
 * Access tokens for things that aren't a browser. Only a hash is stored, so a token is shown once and can't be read back.
 *   claude   the connector: read pieces and the library, save items, hand in reviews
 *   bridge   the computer that runs Claude Code: pick up review requests and hand in results
 *   capture  the browser extension: save things to the library, nothing else
 */
export const SCOPES = ["claude", "bridge", "capture"] as const;
export type Scope = (typeof SCOPES)[number];

export const hashToken = (t: string): string => createHash("sha256").update(t).digest("base64url");
export const randomToken = (prefix: string): string => `${prefix}_${randomBytes(32).toString("base64url")}`;

export interface TokenInfo {
  id: string;
  name: string;
  kind: string;
  scope: Scope;
  createdAt: string;
  lastUsedAt: string | null;
}

export async function listTokens(): Promise<TokenInfo[]> {
  const rows = await all(
    "SELECT id, name, kind, scope, created_at, last_used_at FROM tokens WHERE kind IN ('static', 'refresh') ORDER BY created_at DESC",
  );
  return rows.map((r) => ({
    id: String(r.id),
    name: String(r.name),
    kind: String(r.kind),
    scope: String(r.scope) as Scope,
    createdAt: String(r.created_at),
    lastUsedAt: r.last_used_at ? String(r.last_used_at) : null,
  }));
}

export async function createToken(name: string, scope: Scope): Promise<{ id: string; token: string }> {
  const token = randomToken(`stet_${scope}`);
  const id = newId();
  await run("INSERT INTO tokens (id, name, kind, hash, scope, created_at) VALUES (?, ?, 'static', ?, ?, ?)", [
    id,
    name,
    hashToken(token),
    scope,
    now(),
  ]);
  return { id, token };
}

/** Revoking a connector's sign-in also ends the short-lived tokens it was given. */
export async function revokeToken(id: string): Promise<void> {
  const t = await one("SELECT kind, client_id FROM tokens WHERE id = ?", [id]);
  if (!t) return;
  if (t.kind === "refresh" && t.client_id) await run("DELETE FROM tokens WHERE client_id = ?", [t.client_id]);
  else await run("DELETE FROM tokens WHERE id = ?", [id]);
}

export function bearer(req: Request): string | null {
  const m = req.headers.get("authorization")?.match(/^Bearer\s+(\S+)$/i);
  return m ? m[1] : null;
}

export async function checkToken(req: Request, scopes: Scope[]): Promise<boolean> {
  const t = bearer(req);
  if (!t) return false;
  const r = await one("SELECT id, scope, expires_at, last_used_at FROM tokens WHERE hash = ? AND kind IN ('static', 'access')", [
    hashToken(t),
  ]);
  if (!r || !scopes.includes(String(r.scope) as Scope)) return false;
  if (r.expires_at && Date.parse(String(r.expires_at)) < Date.now()) return false;
  if (!r.last_used_at || Date.now() - Date.parse(String(r.last_used_at)) > 60_000)
    await run("UPDATE tokens SET last_used_at = ? WHERE id = ?", [now(), r.id as string]);
  return true;
}
