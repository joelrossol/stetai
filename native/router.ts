import { useSyncExternalStore } from "react";

/** Where you are in the app. It's kept here rather than in the window's address, which the app doesn't own. */
let path = "/";
const trail: string[] = [];
const ahead: string[] = [];
const listeners = new Set<() => void>();
const tell = () => listeners.forEach((f) => f());

export const here = (): string => path;

export function go(to: string, replace = false): void {
  if (to === path) return;
  if (!replace) {
    trail.push(path);
    ahead.length = 0;
  }
  path = to;
  tell();
}
export function back(): void {
  const to = trail.pop();
  if (to === undefined) return;
  ahead.push(path);
  path = to;
  tell();
}
export function forward(): void {
  const to = ahead.pop();
  if (to === undefined) return;
  trail.push(path);
  path = to;
  tell();
}
export function home(): void {
  trail.length = ahead.length = 0;
  path = "/";
  tell();
}

export interface Route {
  view: "home" | "pieces" | "write" | "review" | "saved" | "research";
  id: string | null;
  desk: string | null;
}

export function parseRoute(pathname: string): Route {
  const [a, id, b, desk] = pathname.split("/").filter(Boolean);
  if (a === "pieces" && id && b === "review") return { view: "review", id, desk: desk ?? "report" };
  if (a === "pieces" && id) return { view: "write", id, desk: null };
  if (a === "pieces") return { view: "pieces", id: null, desk: null };
  if (a === "saved") return { view: "saved", id: id ?? null, desk: null };
  if (a === "research") return { view: "research", id: id ?? null, desk: null };
  return { view: "home", id: null, desk: null };
}

export function useRoute(): Route {
  const p = useSyncExternalStore(
    (f) => {
      listeners.add(f);
      return () => listeners.delete(f);
    },
    () => path,
    () => path,
  );
  return parseRoute(p);
}
