import "server-only";
import { createHash } from "node:crypto";
import { batch, newId, now, one, run } from "./db";
import { env } from "./env";
import { safeEqual } from "./session";
import { hashToken, randomToken } from "./tokens";

/**
 * A small OAuth server so Claude can connect to this copy of Stet. Only the signed-in owner can approve a connection.
 * Connections must use PKCE, codes work once, and refresh tokens change every time they're used.
 */

const ACCESS_MS = 3_600_000;
const REFRESH_MS = 90 * 864e5;
const CODE_MS = 5 * 60_000;

/** Claude's own callback addresses, plus this computer for Claude Code. More can be added with STET_OAUTH_REDIRECT_HOSTS. */
export function redirectAllowed(uri: string): boolean {
  try {
    const u = new URL(uri);
    if (u.hash || u.username || u.password) return false;
    if (u.protocol === "http:") return ["localhost", "127.0.0.1", "[::1]"].includes(u.hostname);
    if (u.protocol !== "https:") return false;
    const extra = env("STET_OAUTH_REDIRECT_HOSTS")
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean);
    return ["claude.ai", "claude.com", ...extra].includes(u.hostname);
  } catch {
    return false;
  }
}

export interface OAuthClient {
  id: string;
  name: string;
  redirectUris: string[];
}

export async function registerClient(name: string, redirectUris: string[]): Promise<OAuthClient> {
  const id = `client_${newId()}`;
  // Anyone can register, so old registrations that were never approved are cleared out.
  await run(
    "DELETE FROM oauth_clients WHERE created_at < ? AND id NOT IN (SELECT client_id FROM tokens WHERE client_id IS NOT NULL)",
    [new Date(Date.now() - 864e5).toISOString()],
  );
  await run("INSERT INTO oauth_clients (id, name, redirect_uris, created_at) VALUES (?, ?, ?, ?)", [
    id,
    name,
    JSON.stringify(redirectUris),
    now(),
  ]);
  return { id, name, redirectUris };
}

export async function getClient(id: string): Promise<OAuthClient | null> {
  const r = await one("SELECT * FROM oauth_clients WHERE id = ?", [id]);
  return r ? { id: String(r.id), name: String(r.name), redirectUris: JSON.parse(String(r.redirect_uris)) as string[] } : null;
}

/** On this computer the port can change between sign-ins, so only the rest of the address has to match. */
export function redirectMatches(registered: string[], uri: string): boolean {
  if (!redirectAllowed(uri)) return false;
  return registered.some((r) => {
    if (r === uri) return true;
    const a = new URL(r);
    const b = new URL(uri);
    return (
      a.protocol === "http:" &&
      b.protocol === "http:" &&
      a.hostname === b.hostname &&
      a.pathname === b.pathname &&
      a.search === b.search
    );
  });
}

export async function issueCode(clientId: string, redirectUri: string, challenge: string): Promise<string> {
  const code = randomToken("code");
  await run("INSERT INTO oauth_codes (hash, client_id, redirect_uri, challenge, expires_at) VALUES (?, ?, ?, ?, ?)", [
    hashToken(code),
    clientId,
    redirectUri,
    challenge,
    new Date(Date.now() + CODE_MS).toISOString(),
  ]);
  return code;
}

export interface TokenReply {
  access_token: string;
  token_type: "Bearer";
  expires_in: number;
  refresh_token: string;
  scope: string;
}

async function issueTokens(clientId: string): Promise<TokenReply> {
  const access = randomToken("stet_access");
  const refresh = randomToken("stet_refresh");
  const client = await getClient(clientId);
  const name = client?.name ?? "Claude";
  const insert = (kind: string, token: string, ms: number) => ({
    sql: "INSERT INTO tokens (id, name, kind, hash, scope, client_id, expires_at, created_at, last_used_at) VALUES (?, ?, ?, ?, 'claude', ?, ?, ?, ?)",
    args: [newId(), name, kind, hashToken(token), clientId, new Date(Date.now() + ms).toISOString(), now(), now()],
  });
  await batch([
    { sql: "DELETE FROM tokens WHERE kind = 'access' AND expires_at < ?", args: [now()] },
    insert("access", access, ACCESS_MS),
    insert("refresh", refresh, REFRESH_MS),
  ]);
  return { access_token: access, token_type: "Bearer", expires_in: ACCESS_MS / 1000, refresh_token: refresh, scope: "stet" };
}

export async function exchangeCode(args: {
  code: string;
  clientId: string;
  redirectUri: string;
  verifier: string;
}): Promise<TokenReply | null> {
  const r = await one("SELECT * FROM oauth_codes WHERE hash = ?", [hashToken(args.code)]);
  if (!r) return null;
  // Deleting first means a code can't be used twice, even by two requests at once.
  if (!(await run("DELETE FROM oauth_codes WHERE hash = ?", [r.hash as string]))) return null;
  if (Date.parse(String(r.expires_at)) < Date.now() || r.client_id !== args.clientId || r.redirect_uri !== args.redirectUri)
    return null;
  const challenge = createHash("sha256").update(args.verifier).digest("base64url");
  if (!safeEqual(challenge, String(r.challenge))) return null;
  return issueTokens(args.clientId);
}

export async function refreshTokens(token: string, clientId: string): Promise<TokenReply | null> {
  const r = await one("SELECT id, client_id, expires_at FROM tokens WHERE hash = ? AND kind = 'refresh'", [hashToken(token)]);
  if (!r || r.client_id !== clientId || Date.parse(String(r.expires_at)) < Date.now()) return null;
  if (!(await run("DELETE FROM tokens WHERE id = ?", [r.id as string]))) return null;
  return issueTokens(clientId);
}

/** The address people reach this copy at. Vercel passes the public host and protocol along. */
export function originOf(req: Request): string {
  const url = new URL(req.url);
  const host = req.headers.get("x-forwarded-host") ?? req.headers.get("host") ?? url.host;
  const proto = req.headers.get("x-forwarded-proto") ?? (/^(localhost|127\.0\.0\.1|\[::1\])(:|$)/.test(host) ? "http" : "https");
  return `${proto.split(",")[0]}://${host}`;
}
