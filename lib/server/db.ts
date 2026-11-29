import "server-only";
import { mkdirSync } from "node:fs";
import path from "node:path";
import type { Client, InStatement, InValue } from "@libsql/client";
import { databaseEnv, onVercel } from "./env";

/** Safe to run every time: works for a local file and for Turso. */
const SCHEMA = [
  `CREATE TABLE IF NOT EXISTS folders (id TEXT PRIMARY KEY, name TEXT NOT NULL, parent_id TEXT, position INTEGER NOT NULL DEFAULT 0)`,
  `CREATE TABLE IF NOT EXISTS labels (id TEXT PRIMARY KEY, name TEXT NOT NULL UNIQUE)`,
  `CREATE TABLE IF NOT EXISTS pieces (
    id TEXT PRIMARY KEY, title TEXT NOT NULL DEFAULT '', type TEXT NOT NULL, status TEXT NOT NULL, folder_id TEXT,
    dek TEXT NOT NULL DEFAULT '', kicker TEXT NOT NULL DEFAULT '', work TEXT NOT NULL DEFAULT '', issue TEXT NOT NULL DEFAULT '', cover TEXT,
    doc TEXT NOT NULL, excerpt TEXT NOT NULL DEFAULT '', words INTEGER NOT NULL DEFAULT 0, rev INTEGER NOT NULL DEFAULT 1,
    due TEXT, published_at TEXT, created_at TEXT NOT NULL, updated_at TEXT NOT NULL, deleted_at TEXT)`,
  `CREATE INDEX IF NOT EXISTS pieces_updated ON pieces (updated_at)`,
  `CREATE TABLE IF NOT EXISTS piece_labels (piece_id TEXT NOT NULL, label_id TEXT NOT NULL, PRIMARY KEY (piece_id, label_id))`,
  `CREATE TABLE IF NOT EXISTS versions (id TEXT PRIMARY KEY, piece_id TEXT NOT NULL, title TEXT NOT NULL, reason TEXT NOT NULL, doc TEXT NOT NULL, words INTEGER NOT NULL, created_at TEXT NOT NULL)`,
  `CREATE INDEX IF NOT EXISTS versions_piece ON versions (piece_id, created_at)`,
  `CREATE TABLE IF NOT EXISTS saved (
    id TEXT PRIMARY KEY, kind TEXT NOT NULL, title TEXT NOT NULL, url TEXT NOT NULL DEFAULT '', source TEXT NOT NULL DEFAULT '',
    published TEXT NOT NULL DEFAULT '', image TEXT, length TEXT NOT NULL DEFAULT '', text TEXT NOT NULL DEFAULT '', note TEXT NOT NULL DEFAULT '', created_at TEXT NOT NULL)`,
  `CREATE TABLE IF NOT EXISTS saved_labels (saved_id TEXT NOT NULL, label_id TEXT NOT NULL, PRIMARY KEY (saved_id, label_id))`,
  `CREATE TABLE IF NOT EXISTS highlights (id TEXT PRIMARY KEY, saved_id TEXT NOT NULL, text TEXT NOT NULL, at TEXT NOT NULL DEFAULT '', created_at TEXT NOT NULL)`,
  `CREATE TABLE IF NOT EXISTS uses (saved_id TEXT NOT NULL, piece_id TEXT NOT NULL, PRIMARY KEY (saved_id, piece_id))`,
  `CREATE TABLE IF NOT EXISTS jobs (
    id TEXT PRIMARY KEY, kind TEXT NOT NULL, piece_id TEXT, input TEXT NOT NULL, status TEXT NOT NULL, runner TEXT, error TEXT, output TEXT,
    lease_until TEXT, seen TEXT, created_at TEXT NOT NULL, updated_at TEXT NOT NULL)`,
  `CREATE INDEX IF NOT EXISTS jobs_status ON jobs (status, created_at)`,
  `CREATE TABLE IF NOT EXISTS reviews (id TEXT PRIMARY KEY, piece_id TEXT NOT NULL, kind TEXT NOT NULL, blocks TEXT NOT NULL DEFAULT '[]', headline TEXT NOT NULL DEFAULT '', summary TEXT NOT NULL DEFAULT '',
    ratings TEXT NOT NULL DEFAULT '[]', letter TEXT, dropped INTEGER NOT NULL DEFAULT 0, created_at TEXT NOT NULL)`,
  `CREATE INDEX IF NOT EXISTS reviews_piece ON reviews (piece_id, kind, created_at)`,
  `CREATE TABLE IF NOT EXISTS findings (
    id TEXT PRIMARY KEY, review_id TEXT NOT NULL, piece_id TEXT NOT NULL, desk TEXT NOT NULL, category TEXT NOT NULL, rating TEXT NOT NULL, label TEXT NOT NULL,
    why TEXT NOT NULL, tone TEXT NOT NULL, block INTEGER NOT NULL, joins_to INTEGER, quote TEXT NOT NULL, action TEXT NOT NULL, text TEXT NOT NULL,
    alternatives TEXT NOT NULL, scale TEXT, saved_id TEXT, state TEXT NOT NULL DEFAULT 'open', final_text TEXT, ord INTEGER NOT NULL, decided_at TEXT)`,
  `CREATE INDEX IF NOT EXISTS findings_review ON findings (review_id, ord)`,
  `CREATE TABLE IF NOT EXISTS research (id TEXT PRIMARY KEY, question TEXT NOT NULL, job_id TEXT NOT NULL, brief TEXT NOT NULL DEFAULT '[]', sources TEXT NOT NULL DEFAULT '[]', created_at TEXT NOT NULL)`,
  `CREATE TABLE IF NOT EXISTS files (id TEXT PRIMARY KEY, name TEXT NOT NULL, mime TEXT NOT NULL, bytes BLOB NOT NULL, created_at TEXT NOT NULL)`,
  `CREATE TABLE IF NOT EXISTS settings (key TEXT PRIMARY KEY, value TEXT NOT NULL)`,
  `CREATE TABLE IF NOT EXISTS tokens (id TEXT PRIMARY KEY, name TEXT NOT NULL, kind TEXT NOT NULL, hash TEXT NOT NULL UNIQUE, scope TEXT NOT NULL, client_id TEXT, expires_at TEXT, created_at TEXT NOT NULL, last_used_at TEXT)`,
  `CREATE TABLE IF NOT EXISTS oauth_clients (id TEXT PRIMARY KEY, name TEXT NOT NULL, redirect_uris TEXT NOT NULL, created_at TEXT NOT NULL)`,
  `CREATE TABLE IF NOT EXISTS oauth_codes (hash TEXT PRIMARY KEY, client_id TEXT NOT NULL, redirect_uri TEXT NOT NULL, challenge TEXT NOT NULL, expires_at TEXT NOT NULL)`,
  `CREATE TABLE IF NOT EXISTS attempts (ip TEXT NOT NULL, at TEXT NOT NULL)`,
  `CREATE VIRTUAL TABLE IF NOT EXISTS search USING fts5(kind UNINDEXED, ref UNINDEXED, title, body, tokenize = 'porter unicode61')`,
];

let ready: Promise<Client> | null = null;

async function open(): Promise<Client> {
  const found = databaseEnv();
  let url = found?.url;
  if (!url) {
    if (onVercel()) throw new Error("No database is connected. Add Turso from the Vercel Marketplace, then redeploy.");
    const dir = process.env.STET_DATA_DIR || path.join(process.cwd(), "data");
    mkdirSync(dir, { recursive: true });
    url = `file:${path.join(dir, "stet.db")}`;
  }
  // Remote databases use the fetch-based client, which needs no native module on Vercel.
  const { createClient } = url.startsWith("file:") ? await import("@libsql/client") : await import("@libsql/client/web");
  const client = createClient({ url, authToken: found?.token });
  await client.batch(SCHEMA, "write");
  return client;
}

export function db(): Promise<Client> {
  if (!ready) {
    ready = open();
    ready.catch(() => (ready = null));
  }
  return ready;
}

export type Row = Record<string, InValue>;

export async function all<T = Row>(sql: string, args: InValue[] = []): Promise<T[]> {
  const r = await (await db()).execute({ sql, args });
  return r.rows as unknown as T[];
}

export async function one<T = Row>(sql: string, args: InValue[] = []): Promise<T | null> {
  return (await all<T>(sql, args))[0] ?? null;
}

export async function run(sql: string, args: InValue[] = []): Promise<number> {
  return (await (await db()).execute({ sql, args })).rowsAffected;
}

export async function batch(statements: InStatement[]): Promise<void> {
  if (statements.length) await (await db()).batch(statements, "write");
}

const ALPHABET = "abcdefghijkmnpqrstuvwxyz23456789";
export function newId(): string {
  return Array.from(crypto.getRandomValues(new Uint8Array(14)), (n) => ALPHABET[n % 32]).join("");
}

export const now = (): string => new Date().toISOString();
