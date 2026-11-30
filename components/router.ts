"use client";

import { usePathname } from "next/navigation";
import { local } from "./local";

/** Moves around inside the app without asking the server for a page. */
export const here = (): string => window.location.pathname;

export function go(path: string, replace = false): void {
  if (path === here()) return;
  // Pages of the demo are marked, so the window's history can't lead back to them once it's gone.
  window.history[replace ? "replaceState" : "pushState"](local() ? { stetDemo: true } : null, "", path);
}

/** Once the demo is closed, its pages may still be in the window's history. Going back to one leads home instead. */
export function leaveDemo(): void {
  if (!local() && (window.history.state as { stetDemo?: boolean } | null)?.stetDemo) go("/", true);
}
// Listening from the moment this loads puts it ahead of Next's own listener, so no such page opens even for an instant.
if (typeof window !== "undefined") window.addEventListener("popstate", leaveDemo);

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
