"use client";

/** The demo, while it's open. It answers in this window in place of the server, and nothing it's told leaves here. */
export interface Local {
  answer: (method: string, path: string, body: Record<string, unknown>) => Promise<unknown>;
  zip: () => Promise<Uint8Array>;
}

let open: Local | null = null;
export const local = (): Local | null => open;
export const setLocal = (l: Local | null): void => {
  open = l;
};
