"use client";

import { bring, demoStudio, ownPieces } from "@/lib/local/demo";
import { exportZip } from "@/lib/local/export";
import { Jobs } from "@/lib/local/jobs";
import { answer } from "@/lib/local/routes";
import type { Runner } from "@/lib/local/runner";
import type { Piece } from "@/lib/types";
import type { Local } from "./local";

/** The web version's demo. It's loaded only when someone asks to look around. */
export interface Demo extends Local {
  /** Titles of what was written here, rather than made up. */
  mine: () => string[];
  /** Hands over each of those that isn't in "done" yet. */
  bring: (keep: (p: Omit<Piece, "folderId" | "labels">) => Promise<unknown>, done: Set<string>) => Promise<void>;
}

const OFF = "Claude doesn’t run in the demo. “The Second Act Problem” has finished reviews to try.";
const claude: Runner = {
  off: OFF,
  ready: false,
  web: false,
  ask: () => Promise.reject(new Error(OFF)),
  readPage: () => Promise.resolve(null),
};

export async function openDemo(): Promise<Demo> {
  const { studio, ids } = await demoStudio();
  const backend = { studio, claude, jobs: new Jobs(studio, claude) };
  return {
    mine: () => ownPieces(studio, ids),
    bring: (keep, done) => bring(studio, keep, ids, done),
    answer: (method, path, body) => answer(backend, method, path, body),
    zip: () => exportZip(studio),
  };
}
