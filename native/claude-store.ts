import type { Row, Store } from "@/lib/local/store";

/** Keeps the installed app's studio in Claude's storage. */

class StoreError extends Error {}

interface DbSnap {
  exists: boolean;
  data(): Row | undefined;
}
interface DbQuery {
  where(field: string, op: string, value: unknown): DbQuery;
  orderBy(field: string, dir?: "asc" | "desc"): DbQuery;
  limit(n: number): DbQuery;
  get(): Promise<{ docs: DbSnap[] }>;
  onSnapshot(
    next: (s: { docs: DbSnap[]; metadata: { fromCache: boolean } }) => void,
    error?: (e: { code: string }) => void,
  ): () => void;
}
export interface Db {
  doc(path: string): { get(): Promise<DbSnap>; set(data: Row): Promise<void>; delete(): Promise<void> };
  collection(path: string): DbQuery;
}

const PAGE = 200;
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

const EXPLAIN: Record<string, string> = {
  quota_exceeded: "Claude’s storage for Stet is full. Download everything, then erase old pieces from the Trash.",
  revoked: "Stet lost access to its storage. Close the app and open it again.",
  not_granted: "Stet isn’t allowed to use its storage here.",
  capability_disabled: "Claude’s storage isn’t available here. Try updating the Claude app.",
  capability_removed: "Claude’s storage isn’t available here. Try updating the Claude app.",
  invalid_argument: "That couldn’t be saved.",
};

/** A private database that belongs to this artifact. Only its owner can read or write it. */
export class ClaudeStore implements Store {
  /** One write at a time for each document, in order. */
  private queue = new Map<string, Promise<unknown>>();
  constructor(private db: Db) {}

  private async attempt<T>(work: () => Promise<T>): Promise<T> {
    for (let n = 0; ; n++)
      try {
        return await work();
      } catch (e) {
        const code = (e as { code?: string })?.code ?? "unavailable";
        const passing = code === "unavailable" || code === "resource_exhausted";
        if (!passing || n >= 3) throw new StoreError(EXPLAIN[code] ?? "Can’t reach Claude’s storage. Check your connection.");
        await wait((code === "unavailable" ? 400 : 1500) * 2 ** n * (0.7 + Math.random() * 0.6));
      }
  }
  private inOrder<T>(path: string, work: () => Promise<T>): Promise<T> {
    const next = (this.queue.get(path) ?? Promise.resolve()).catch(() => null).then(() => this.attempt(work));
    this.queue.set(path, next);
    void next
      .catch(() => null)
      .finally(() => {
        if (this.queue.get(path) === next) this.queue.delete(path);
      });
    return next;
  }

  async get(path: string) {
    const s = await this.attempt(() => this.db.doc(path).get());
    return s.exists ? (structuredClone(s.data()) as Row) : null;
  }
  set(path: string, row: Row) {
    return this.inOrder(path, () => this.db.doc(path).set(row));
  }
  del(path: string) {
    return this.inOrder(path, () => this.db.doc(path).delete());
  }
  async all(collection: string) {
    const out: Row[] = [];
    for (;;) {
      let q = this.db.collection(collection).orderBy("id").limit(PAGE);
      if (out.length) q = q.where("id", ">", out[out.length - 1].id);
      const { docs } = await this.attempt(() => q.get());
      out.push(...docs.map((d) => structuredClone(d.data()) as Row));
      if (docs.length < PAGE) return out;
    }
  }
  async where(collection: string, field: string, value: string) {
    const q = this.db.collection(collection).where(field, "==", value).limit(1000);
    const { docs } = await this.attempt(() => q.get());
    return docs.map((d) => structuredClone(d.data()) as Row);
  }
  watch(collection: string, changed: (rows: Row[]) => void) {
    // The newest few are enough to notice a piece being edited somewhere else.
    return this.db
      .collection(collection)
      .orderBy("updatedAt", "desc")
      .limit(50)
      .onSnapshot(
        (s) => s.metadata.fromCache || changed(s.docs.map((d) => structuredClone(d.data()) as Row)),
        () => undefined,
      );
  }
}
