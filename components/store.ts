"use client";

import { create } from "zustand";
import type { DocNode } from "@/lib/doc/model";
import { docWords, excerptOf } from "@/lib/doc/model";
import type { Bootstrap, Finding, FindingState, Job, Label, Piece, PieceMeta, Review, SavedMeta } from "@/lib/types";
import type { JobInput } from "@/lib/server/jobs";
import { api, ApiError } from "./api";
import { SAVE_DELAY } from "./platform";

export type SaveState = "saved" | "dirty" | "saving" | "error" | "conflict";
export interface Toast {
  text: string;
  action?: string;
  run?: () => void;
}
export interface Filters {
  type?: string;
  status?: string;
  folder?: string;
  label?: string;
  trash?: boolean;
}

type PiecePatch = Partial<Omit<Piece, "id" | "rev" | "words" | "excerpt" | "createdAt" | "updatedAt" | "deletedAt">> & {
  deleted?: boolean;
};

interface State {
  boot: Bootstrap | null;
  bootError: string | null;
  full: Record<string, Piece>;
  saving: Record<string, SaveState>;
  conflict: Record<string, Piece>;
  /** Goes up when the editor should throw away what it shows and read the piece again. */
  epoch: Record<string, number>;
  reviews: Record<string, { reviews: Review[]; findings: Finding[] }>;
  toast: Toast | null;
  dialog: "new" | "settings" | null;
  settingsTab: string;
  filters: Filters;
  load: () => Promise<void>;
  say: (text: string, action?: string, run?: () => void) => void;
  fail: (e: unknown) => void;
  set: (p: Partial<Pick<State, "toast" | "dialog" | "settingsTab" | "filters">>) => void;
  patchBoot: (p: Partial<Bootstrap>) => void;
  open: (id: string) => Promise<Piece>;
  createPiece: (p: {
    title?: string;
    type: string;
    folderId?: string | null;
    labels?: string[];
    doc?: DocNode;
  }) => Promise<Piece>;
  edit: (id: string, patch: PiecePatch) => void;
  flush: (id: string) => Promise<void>;
  /** Sends everything that hasn't been saved. */
  settle: () => Promise<void>;
  /** Forgets what's on screen, so nothing from one studio shows in another. */
  clear: () => void;
  resolve: (id: string, keep: "mine" | "theirs") => Promise<void>;
  takePiece: (p: Piece) => void;
  replacePiece: (p: Piece) => void;
  setTrash: (id: string, deleted: boolean) => Promise<void>;
  loadReviews: (id: string) => Promise<void>;
  decide: (f: Finding, state: FindingState, finalText?: string | null) => Promise<void>;
  ask: (input: JobInput) => Promise<Job | null>;
  cancel: (id: string) => Promise<void>;
  takeSaved: (s: SavedMeta) => void;
  label: (name: string) => Promise<Label | null>;
}

const timers = new Map<string, ReturnType<typeof setTimeout>>();
const pending = new Map<string, PiecePatch>();
const inFlight = new Map<string, Promise<void>>();
let toastTimer: ReturnType<typeof setTimeout>;

const draftKey = (id: string) => `stet-draft-${id}`;
/** A copy of unsaved typing, in case the window closes. The demo keeps none. */
const keepDraft = (id: string, rev: number, patch: PiecePatch) => {
  if (useStore.getState().boot?.demo) return;
  try {
    localStorage.setItem(draftKey(id), JSON.stringify({ rev, patch }));
  } catch {
    // Storage can be full or off. The server copy is the one that matters.
  }
};
const dropDraft = (id: string) => {
  try {
    localStorage.removeItem(draftKey(id));
  } catch {
    // Nothing to do.
  }
};
const readDraft = (id: string): { rev: number; patch: PiecePatch } | null => {
  try {
    return JSON.parse(localStorage.getItem(draftKey(id)) ?? "null") as { rev: number; patch: PiecePatch } | null;
  } catch {
    return null;
  }
};

const metaOf = (p: Piece): PieceMeta => ({
  id: p.id,
  title: p.title,
  type: p.type,
  status: p.status,
  folderId: p.folderId,
  labels: p.labels,
  excerpt: p.excerpt,
  words: p.words,
  due: p.due,
  publishedAt: p.publishedAt,
  createdAt: p.createdAt,
  updatedAt: p.updatedAt,
  deletedAt: p.deletedAt,
});

export const useStore = create<State>((set, get) => {
  const takePiece = (p: Piece) =>
    set((s) => ({
      full: { ...s.full, [p.id]: p },
      boot: s.boot && {
        ...s.boot,
        pieces: s.boot.pieces.some((x) => x.id === p.id)
          ? s.boot.pieces.map((x) => (x.id === p.id ? metaOf(p) : x))
          : [metaOf(p), ...s.boot.pieces],
      },
    }));
  const mark = (id: string, st: SaveState) => set((s) => ({ saving: { ...s.saving, [id]: st } }));
  const schedule = (id: string, ms: number) => {
    clearTimeout(timers.get(id));
    timers.set(
      id,
      setTimeout(() => void get().flush(id), ms),
    );
  };

  return {
    boot: null,
    bootError: null,
    full: {},
    saving: {},
    conflict: {},
    epoch: {},
    reviews: {},
    toast: null,
    dialog: null,
    settingsTab: "general",
    filters: {},

    load: async () => {
      try {
        set({ boot: await api<Bootstrap>("/api/bootstrap"), bootError: null });
      } catch (e) {
        set({ bootError: e instanceof Error ? e.message : "Couldn’t load." });
      }
    },
    say: (text, action, run) => {
      clearTimeout(toastTimer);
      set({ toast: { text, action, run } });
      toastTimer = setTimeout(() => set({ toast: null }), 5000);
    },
    fail: (e) => get().say(e instanceof Error ? e.message : "Something went wrong."),
    set: (p) => set(p),
    patchBoot: (p) => set((s) => ({ boot: s.boot && { ...s.boot, ...p } })),

    open: async (id) => {
      const have = get().full[id];
      if (have && get().saving[id] && get().saving[id] !== "saved") return have;
      let p = await api<Piece>(`/api/pieces/${id}`);
      const draft = readDraft(id);
      if (draft && !pending.has(id)) {
        if (draft.rev === p.rev) {
          p = { ...p, ...draft.patch } as Piece;
          pending.set(id, draft.patch);
          mark(id, "dirty");
          schedule(id, 100);
          get().say("Recovered changes that hadn’t been saved");
        } else if (draft.patch.doc) {
          // Both copies changed. Nothing is thrown away until the writer chooses.
          set((s) => ({ conflict: { ...s.conflict, [id]: p } }));
          pending.set(id, draft.patch);
          p = { ...p, ...draft.patch } as Piece;
          mark(id, "conflict");
        } else dropDraft(id);
      }
      takePiece(p);
      return p;
    },

    createPiece: async (body) => {
      const p = await api<Piece>("/api/pieces", { body });
      takePiece(p);
      return p;
    },

    /** Changes show at once and are sent a moment later, together. */
    edit: (id, patch) => {
      const cur = get().full[id];
      if (!cur) return;
      const next = { ...cur, ...patch, updatedAt: new Date().toISOString() } as Piece;
      if (patch.doc) {
        next.words = docWords(patch.doc);
        next.excerpt = excerptOf(patch.doc);
      }
      takePiece(next);
      pending.set(id, { ...pending.get(id), ...patch });
      keepDraft(id, cur.rev, pending.get(id)!);
      if (get().saving[id] === "conflict") return;
      mark(id, "dirty");
      schedule(id, SAVE_DELAY);
    },

    flush: async (id) => {
      clearTimeout(timers.get(id));
      if (inFlight.has(id)) {
        await inFlight.get(id);
        if (pending.has(id)) return get().flush(id);
        return;
      }
      const patch = pending.get(id);
      const cur = get().full[id];
      if (!patch || !cur || get().saving[id] === "conflict") return;
      pending.delete(id);
      mark(id, "saving");
      const work = (async () => {
        try {
          const saved = await api<Piece>(`/api/pieces/${id}`, {
            method: "PATCH",
            body: { ...patch, rev: cur.rev },
            keepalive: JSON.stringify(patch).length < 60_000,
          });
          const later = pending.get(id);
          takePiece({ ...saved, ...later } as Piece);
          if (later) {
            keepDraft(id, saved.rev, later);
            mark(id, "dirty");
            schedule(id, 400);
          } else {
            dropDraft(id);
            mark(id, "saved");
          }
        } catch (e) {
          pending.set(id, { ...patch, ...pending.get(id) });
          if (e instanceof ApiError && e.status === 409) {
            set((s) => ({ conflict: { ...s.conflict, [id]: e.data as Piece } }));
            mark(id, "conflict");
          } else {
            mark(id, "error");
            schedule(id, 4000);
          }
        }
      })();
      inFlight.set(id, work);
      await work;
      inFlight.delete(id);
    },

    settle: async () => {
      await Promise.all([...pending.keys()].map((id) => get().flush(id)));
    },

    clear: () => {
      timers.forEach(clearTimeout);
      timers.clear();
      pending.clear();
      set({
        boot: null,
        bootError: null,
        full: {},
        saving: {},
        conflict: {},
        reviews: {},
        toast: null,
        dialog: null,
        settingsTab: "general",
        filters: {},
      });
    },

    resolve: async (id, keep) => {
      const theirs = get().conflict[id];
      if (!theirs) return;
      try {
        if (keep === "theirs") {
          get().replacePiece(await api<Piece>(`/api/pieces/${id}`));
        } else {
          // The other copy is kept as a version before this one replaces it.
          await api(`/api/pieces/${id}/versions`, { method: "POST" });
          const fresh = await api<Piece>(`/api/pieces/${id}`);
          const mine = { ...get().full[id], rev: fresh.rev };
          takePiece(mine);
          pending.set(id, { ...pending.get(id), doc: mine.doc, title: mine.title });
        }
        set((s) => {
          const { [id]: _gone, ...rest } = s.conflict;
          void _gone;
          return { conflict: rest };
        });
        mark(id, keep === "mine" ? "dirty" : "saved");
        if (keep === "mine") await get().flush(id);
      } catch (e) {
        get().fail(e);
      }
    },

    takePiece,
    replacePiece: (p) => {
      pending.delete(p.id);
      dropDraft(p.id);
      takePiece(p);
      mark(p.id, "saved");
      set((st) => ({ epoch: { ...st.epoch, [p.id]: (st.epoch[p.id] ?? 0) + 1 } }));
    },

    setTrash: async (id, deleted) => {
      try {
        await get().flush(id);
        takePiece(await api<Piece>(`/api/pieces/${id}`, { method: "PATCH", body: { deleted } }));
        get().say(deleted ? "Moved to Trash" : "Restored", "Undo", () => void get().setTrash(id, !deleted));
      } catch (e) {
        get().fail(e);
      }
    },

    loadReviews: async (id) => {
      const r = await api<{ reviews: Review[]; findings: Finding[] }>(`/api/pieces/${id}/reviews`);
      set((s) => ({ reviews: { ...s.reviews, [id]: r } }));
    },

    decide: async (f, state, finalText = null) => {
      const put = (n: Finding) =>
        set((s) => ({
          reviews: {
            ...s.reviews,
            [f.pieceId]: { ...s.reviews[f.pieceId], findings: s.reviews[f.pieceId].findings.map((x) => (x.id === f.id ? n : x)) },
          },
        }));
      put({ ...f, state, finalText });
      try {
        await api(`/api/findings/${f.id}`, { method: "PATCH", body: { state, finalText } });
      } catch (e) {
        put(f);
        get().fail(e);
      }
    },

    ask: async (input) => {
      try {
        if ("pieceId" in input) await get().flush(input.pieceId);
        const job = await api<Job>("/api/jobs", { body: input });
        const boot = get().boot!;
        get().patchBoot({ jobs: [...boot.jobs.filter((j) => j.id !== job.id), job] });
        return job;
      } catch (e) {
        get().fail(e);
        return null;
      }
    },

    cancel: async (id) => {
      await api(`/api/jobs/${id}`, { method: "DELETE" }).catch(() => null);
      get().patchBoot({ jobs: get().boot!.jobs.filter((j) => j.id !== id) });
    },

    takeSaved: (m) => {
      const boot = get().boot!;
      get().patchBoot({ saved: [m, ...boot.saved.filter((x) => x.id !== m.id)] });
    },

    label: async (name) => {
      try {
        const l = await api<Label>("/api/labels", { body: { name } });
        const boot = get().boot!;
        if (!boot.labels.some((x) => x.id === l.id))
          get().patchBoot({ labels: [...boot.labels, l].sort((a, b) => a.name.localeCompare(b.name)) });
        return l;
      } catch (e) {
        get().fail(e);
        return null;
      }
    },
  };
});

export const say = (text: string, action?: string, run?: () => void) => useStore.getState().say(text, action, run);
export const fail = (e: unknown) => useStore.getState().fail(e);
