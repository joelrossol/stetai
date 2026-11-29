import "server-only";
import { z } from "zod";
import { EDIT_STRENGTHS, STANDARDS } from "@/lib/catalog";
import type { ClaudeStatus, Settings } from "@/lib/types";
import { all, batch, one, run } from "./db";
import { env } from "./env";

export const DEFAULTS: Settings = { byline: "", standard: STANDARDS[1], strength: EDIT_STRENGTHS[0], reader: "", house: [] };

export const settingsPatch = z
  .object({
    byline: z.string().max(120),
    standard: z.enum(STANDARDS),
    strength: z.enum(EDIT_STRENGTHS),
    reader: z.string().max(400),
    house: z.array(z.string().trim().min(1).max(300)).max(60),
  })
  .partial();

export async function getSettings(): Promise<Settings> {
  const rows = await all("SELECT key, value FROM settings WHERE key IN ('byline', 'standard', 'strength', 'reader', 'house')");
  return { ...DEFAULTS, ...Object.fromEntries(rows.map((r) => [String(r.key), JSON.parse(String(r.value))])) } as Settings;
}

export async function patchSettings(p: z.infer<typeof settingsPatch>): Promise<Settings> {
  await batch(
    Object.entries(p).map(([k, v]) => ({
      sql: "INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT (key) DO UPDATE SET value = excluded.value",
      args: [k, JSON.stringify(v)],
    })),
  );
  return getSettings();
}

export const touchBridge = (at: string) =>
  run("INSERT INTO settings (key, value) VALUES ('bridge_seen', ?) ON CONFLICT (key) DO UPDATE SET value = excluded.value", [
    JSON.stringify(at),
  ]);

export const DEFAULT_MODEL = "claude-opus-5-5";
export const model = (): string => env("STET_MODEL") || DEFAULT_MODEL;

const BRIDGE_FRESH_MS = 75_000;

/** Which connection will do the work: the bridge while it's running, then the API key, then Claude by hand. */
export async function claudeStatus(): Promise<ClaudeStatus> {
  const r = await one("SELECT value FROM settings WHERE key = 'bridge_seen'");
  const seen = r ? (JSON.parse(String(r.value)) as string) : null;
  const fresh = seen !== null && Date.now() - Date.parse(seen) < BRIDGE_FRESH_MS;
  const apiKey = Boolean(env("ANTHROPIC_API_KEY"));
  return { mode: fresh ? "bridge" : apiKey ? "api" : "connector", apiKey, bridgeSeen: seen, model: model() };
}
