import type { Db } from "./backend/store";

/** What the Claude app gives this page. Every part can be missing, and the app has to make sense without it. */

export interface Sample {
  json<T>(
    input: string,
    options?: { cache?: boolean; modelTier?: "default" | "complex" | "quick"; signal?: AbortSignal },
  ): Promise<T>;
}
export interface Child {
  stdout: { on(e: "data", f: (chunk: string) => void): void };
  stderr: { on(e: "data", f: (chunk: string) => void): void };
  stdin: { write(s: string): Promise<unknown>; end(): Promise<unknown> };
  on(e: "close", f: (code: number | null, signal: string | null) => void): void;
  on(e: "error", f: (error: Error) => void): void;
  kill(): Promise<unknown>;
}
interface MenuItem {
  label?: string;
  role?: string;
  type?: "separator";
  accelerator?: string;
  submenu?: MenuItem[];
  click?: () => void;
}
export interface Desktop {
  childProcess?: { spawn(command: string, args?: string[]): Child };
  permissions?: { state(name: string): Promise<string>; manage(): Promise<void> };
  Menu?: { setApplicationMenu(t: MenuItem[]): Promise<void> };
  app?: { dock: { setIcon(png: string): Promise<unknown> } };
  install?: { state(): Promise<string>; request(): Promise<string> };
}
interface Assets {
  upload(b: Blob): Promise<{ id: string; url: string }>;
}
interface Downloads {
  save(f: { filename: string; data: Blob | Uint8Array | string }): Promise<unknown>;
}
interface User {
  isOwner(): Promise<boolean>;
}

interface Host {
  db: Db | null;
  user: User | null;
  sample: Sample | null;
  assets: Assets | null;
  downloads: Downloads | null;
  desktop: Desktop | null;
}

declare global {
  interface Window {
    claude?: { use(name: string): Promise<unknown> };
  }
}

const use = async <T>(name: string): Promise<T | null> => {
  try {
    return ((await window.claude?.use(name)) as T | null | undefined) ?? null;
  } catch {
    return null;
  }
};

let found: Promise<Host> | null = null;
export const host = (): Promise<Host> =>
  (found ??= (async () => {
    const [db, user, sample, assets, downloads, desktop] = await Promise.all([
      use<Db>("db"),
      use<User>("user"),
      use<Sample>("sample"),
      use<Assets>("assets"),
      use<Downloads>("downloads"),
      use<Desktop>("desktop"),
    ]);
    return { db, user, sample, assets, downloads, desktop };
  })());

/** Asks again from scratch, for "Try again". */
export const forgetHost = (): void => {
  found = null;
};
