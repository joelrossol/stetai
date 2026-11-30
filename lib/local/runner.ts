import type { z } from "zod";
import type { Task } from "@/lib/claude/prompts";
import type { OUT } from "@/lib/claude/schemas";

export type Kind = keyof typeof OUT;

/** Whatever does Claude's work for a studio that runs in the window. */
export interface Runner {
  /** Why nothing can be asked here, when that's so. */
  readonly off?: string;
  /** Whether it's connected. */
  readonly ready: boolean;
  /** Whether it can search and read the web. */
  readonly web: boolean;
  ask<K extends Kind>(kind: K, task: Task, signal: AbortSignal, deep?: boolean): Promise<z.infer<(typeof OUT)[K]>>;
  /** The page's HTML, or nothing when pages can't be read. */
  readPage(url: string, ask: boolean): Promise<string | null>;
}
