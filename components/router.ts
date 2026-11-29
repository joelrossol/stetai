"use client";

import { usePathname } from "next/navigation";

/** Moves around inside the app without asking the server for a page. */
export const here = (): string => window.location.pathname;

export function go(path: string, replace = false): void {
  if (path === here()) return;
  window.history[replace ? "replaceState" : "pushState"](null, "", path);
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

export const useRoute = (): Route => parseRoute(usePathname() ?? "/");
