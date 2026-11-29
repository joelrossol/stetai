/**
 * Where the installed app keeps things. Everything else in the app goes through this one interface,
 * so moving to another database later means writing one more class here and nothing else.
 */

export type Row = Record<string, unknown>;

export interface Store {
  get(path: string): Promise<Row | null>;
  set(path: string, row: Row): Promise<void>;
  del(path: string): Promise<void>;
  /** Every document in a collection. Each one carries its own "id". */
  all(collection: string): Promise<Row[]>;
  where(collection: string, field: string, value: string): Promise<Row[]>;
  /** Hears about changes made in other windows or on other devices. */
  watch(collection: string, changed: (rows: Row[]) => void): () => void;
}

export class StoreError extends Error {}

/** Keeps everything in this window and nowhere else. The demo runs on it. */
export class MemoryStore implements Store {
  private docs = new Map<string, string>();
  private in = (collection: string): Row[] =>
    [...this.docs.entries()]
      .filter(([p]) => p.slice(0, p.lastIndexOf("/")) === collection)
      .map(([, v]) => JSON.parse(v) as Row)
      .sort((a, b) => String(a.id).localeCompare(String(b.id)));

  async get(path: string) {
    const v = this.docs.get(path);
    return v ? (JSON.parse(v) as Row) : null;
  }
  async set(path: string, row: Row) {
    this.docs.set(path, JSON.stringify(row));
  }
  async del(path: string) {
    this.docs.delete(path);
  }
  async all(collection: string) {
    return this.in(collection);
  }
  async where(collection: string, field: string, value: string) {
    return this.in(collection).filter((r) => r[field] === value);
  }
  watch() {
    return () => undefined;
  }
}

/* ---------- Claude storage ---------- */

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

/* ---------- long text ---------- */

/** A document holds 256 KB. Long text is split, counting three bytes for the widest common characters. */
const CHUNK = 75_000;

export async function putText(store: Store, collection: string, id: string, text: string, extra: Row = {}): Promise<void> {
  const parts = Math.max(1, Math.ceil(text.length / CHUNK));
  for (let i = 1; i < parts; i++)
    await store.set(`${collection}/${id}~${i}`, { id: `${id}~${i}`, s: text.slice(i * CHUNK, (i + 1) * CHUNK) });
  await store.set(`${collection}/${id}`, { ...extra, id, n: parts, s: text.slice(0, CHUNK) });
}

export async function getText(store: Store, collection: string, id: string): Promise<{ text: string; row: Row } | null> {
  const row = await store.get(`${collection}/${id}`);
  if (!row) return null;
  let text = String(row.s ?? "");
  for (let i = 1; i < Number(row.n ?? 1); i++) text += String((await store.get(`${collection}/${id}~${i}`))?.s ?? "");
  return { text, row };
}

export async function delText(store: Store, collection: string, id: string): Promise<void> {
  const row = await store.get(`${collection}/${id}`);
  for (let i = 1; i < Number(row?.n ?? 1); i++) await store.del(`${collection}/${id}~${i}`);
  await store.del(`${collection}/${id}`);
}

/** Every text in a collection, put back together. */
export async function allTexts(store: Store, collection: string): Promise<Map<string, string>> {
  const rows = await store.all(collection);
  const parts = new Map(rows.map((r) => [String(r.id), r]));
  const out = new Map<string, string>();
  for (const [id, r] of parts) {
    if (id.includes("~")) continue;
    let text = String(r.s ?? "");
    for (let i = 1; i < Number(r.n ?? 1); i++) text += String(parts.get(`${id}~${i}`)?.s ?? "");
    out.set(id, text);
  }
  return out;
}
