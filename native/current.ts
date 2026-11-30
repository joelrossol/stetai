import type { Backend } from "@/lib/local/routes";

/** The studio on screen: the demo, or the real one. Never both. */
let backend: Backend | null = null;
export const setBackend = (b: Backend | null): void => {
  backend = b;
};
export const current = (): Backend => {
  if (!backend) throw new Error("Stet is still opening.");
  return backend;
};
