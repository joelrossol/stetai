/**
 * Where a studio that runs in the window keeps things. Everything else goes through this one interface,
 * so moving to another database means writing one more class and nothing else.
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
