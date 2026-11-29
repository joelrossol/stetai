import { EDIT_STRENGTHS, PIECE_TYPES, SAVED_KINDS, STANDARDS, STATUSES, type PieceType, type SavedKind } from "@/lib/catalog";
import type { CleanFinding } from "@/lib/claude/validate";
import { docText, docWords, emptyDoc, excerptOf, type DocNode } from "@/lib/doc/model";
import { cleanUrl, safeUrl } from "@/lib/url";
import type {
  Alternative,
  Finding,
  FindingState,
  Folder,
  Label,
  Piece,
  PieceMeta,
  ResearchSource,
  Review,
  Saved,
  SavedMeta,
  Settings,
  VersionMeta,
} from "@/lib/types";
import { ApiError, missing } from "./errors";
import { match, search, type Entry, type Hit } from "./search";
import { allTexts, delText, getText, putText, type Row, type Store } from "./store";

const ALPHABET = "abcdefghijkmnpqrstuvwxyz23456789";
export const newId = (): string => Array.from(crypto.getRandomValues(new Uint8Array(14)), (n) => ALPHABET[n % 32]).join("");
export const now = (): string => new Date().toISOString();

/** A piece without its text, which is kept separately so the list stays quick to load. */
type Head = Omit<Piece, "doc">;
interface Shelf extends SavedMeta {
  note: string;
  highlights: { id: string; text: string; at: string }[];
}
export interface ResearchRow {
  id: string;
  jobId: string;
  question: string;
  createdAt: string;
  brief: string[];
  sources: Omit<ResearchSource, "savedId">[];
  error: string | null;
}
interface ReviewRow {
  id: string;
  pieceId: string;
  review: Review;
  findings: Finding[];
}

export const DEFAULTS: Settings = { byline: "", standard: STANDARDS[1], strength: EDIT_STRENGTHS[0], reader: "", house: [] };
const KEEP_VERSIONS = 30;
const MAX_DOC = 2_000_000;

const metaOf = ({ dek, kicker, work, issue, cover, rev, ...meta }: Head): PieceMeta => {
  void [dek, kicker, work, issue, cover, rev];
  return meta;
};
const cleanLabel = (s: string) => s.trim().replace(/^#/, "").replace(/\s+/g, " ").toLowerCase();
const cut = (v: unknown, n: number): string => String(v ?? "").slice(0, n);
const pick = <T extends string>(v: unknown, options: readonly T[], fallback: T): T =>
  options.includes(v as T) ? (v as T) : fallback;

export class Studio {
  private heads = new Map<string, Head>();
  private shelf = new Map<string, Shelf>();
  private runs = new Map<string, ResearchRow>();
  private folders: Folder[] = [];
  private labels: Label[] = [];
  private settings: Settings = DEFAULTS;
  private reviewCache = new Map<string, Map<string, ReviewRow>>();
  private reviewTimers = new Map<string, ReturnType<typeof setTimeout>>();
  private index: Map<string, Entry> | null = null;
  /** When this window last saved each piece, so it knows when to look for changes made elsewhere. */
  private wrote = new Map<string, number>();

  constructor(
    readonly store: Store,
    readonly demo: boolean,
  ) {}

  async load(): Promise<void> {
    const [pieces, saved, research, organize, settings] = await Promise.all([
      this.store.all("pieces"),
      this.store.all("saved"),
      this.store.all("research"),
      this.store.get("studio/organize"),
      this.store.get("studio/settings"),
    ]);
    this.heads = new Map(pieces.map((r) => [String(r.id), r as unknown as Head]));
    this.shelf = new Map(saved.map((r) => [String(r.id), r as unknown as Shelf]));
    this.runs = new Map(research.map((r) => [String(r.id), r as unknown as ResearchRow]));
    this.folders = (organize?.folders as Folder[]) ?? [];
    this.labels = (organize?.labels as Label[]) ?? [];
    this.settings = { ...DEFAULTS, ...((settings?.values as Partial<Settings>) ?? {}) };
    this.store.watch("pieces", (rows) => {
      for (const r of rows as unknown as Head[]) {
        const mine = this.heads.get(r.id);
        if (!mine || r.rev > mine.rev) this.heads.set(r.id, r);
      }
    });
  }

  /* ---------- overview ---------- */

  overview() {
    return {
      pieces: [...this.heads.values()].map(metaOf).sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)),
      folders: this.folders,
      labels: [...this.labels].sort((a, b) => a.name.localeCompare(b.name)),
      saved: this.listSaved(),
      research: [...this.runs.values()]
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
        .map(({ id, question, createdAt }) => ({ id, question, createdAt })),
      settings: this.settings,
    };
  }

  getSettings = (): Settings => this.settings;
  async patchSettings(p: Partial<Settings>): Promise<Settings> {
    const n = { ...this.settings };
    if (p.byline !== undefined) n.byline = cut(p.byline, 120);
    if (p.reader !== undefined) n.reader = cut(p.reader, 400);
    if (p.standard !== undefined) n.standard = pick(p.standard, STANDARDS, STANDARDS[1]);
    if (p.strength !== undefined) n.strength = pick(p.strength, EDIT_STRENGTHS, EDIT_STRENGTHS[0]);
    if (p.house !== undefined)
      n.house = p.house
        .map((h) => cut(h, 300).trim())
        .filter(Boolean)
        .slice(0, 60);
    await this.store.set("studio/settings", { id: "settings", values: n });
    this.settings = n;
    return n;
  }

  /* ---------- folders and labels ---------- */

  private async keepOrganize(folders: Folder[], labels: Label[]): Promise<void> {
    await this.store.set("studio/organize", { id: "organize", folders, labels });
    this.folders = folders;
    this.labels = labels;
  }
  async createFolder(name: string, parentId: string | null): Promise<Folder> {
    const parent = this.folders.find((f) => f.id === parentId);
    if (parentId && (!parent || parent.parentId)) throw new ApiError("Folders can be nested one level deep.", 400);
    const f = { id: newId(), name: cut(name.trim(), 80), parentId };
    if (!f.name) throw new ApiError("Give the folder a name.", 400);
    await this.keepOrganize([...this.folders, f], this.labels);
    return f;
  }
  renameFolder(id: string, name: string) {
    return this.keepOrganize(
      this.folders.map((f) => (f.id === id ? { ...f, name: cut(name.trim(), 80) || f.name } : f)),
      this.labels,
    );
  }
  /** Deleting a folder never deletes writing: its pieces become unfiled and its subfolders move up. */
  async deleteFolder(id: string): Promise<void> {
    for (const h of this.heads.values()) if (h.folderId === id) await this.keepHead({ ...h, folderId: null });
    await this.keepOrganize(
      this.folders.filter((f) => f.id !== id).map((f) => (f.parentId === id ? { ...f, parentId: null } : f)),
      this.labels,
    );
  }
  async ensureLabels(names: string[]): Promise<Label[]> {
    const wanted = [...new Set(names.map(cleanLabel).filter(Boolean))].slice(0, 30);
    const fresh = wanted.filter((n) => !this.labels.some((l) => l.name === n)).map((name) => ({ id: newId(), name }));
    if (fresh.length) await this.keepOrganize(this.folders, [...this.labels, ...fresh]);
    return this.labels.filter((l) => wanted.includes(l.name));
  }
  async deleteLabel(id: string): Promise<void> {
    const name = this.labels.find((l) => l.id === id)?.name;
    if (!name) return;
    for (const h of this.heads.values())
      if (h.labels.includes(name)) await this.keepHead({ ...h, labels: h.labels.filter((x) => x !== name) });
    for (const s of this.shelf.values())
      if (s.labels.includes(name)) await this.keepShelf({ ...s, labels: s.labels.filter((x) => x !== name) });
    await this.keepOrganize(
      this.folders,
      this.labels.filter((l) => l.id !== id),
    );
  }

  /* ---------- pieces ---------- */

  private async keepHead(h: Head): Promise<void> {
    await this.store.set(`pieces/${h.id}`, h as unknown as Row);
    this.heads.set(h.id, h);
    this.wrote.set(h.id, Date.now());
  }
  private head(id: string): Head {
    const h = this.heads.get(id);
    if (!h) throw missing("piece");
    return h;
  }
  listPieces = (): PieceMeta[] => [...this.heads.values()].map(metaOf);

  async getPiece(id: string): Promise<Piece> {
    const h = this.head(id);
    const t = await getText(this.store, "texts", id);
    return { ...h, rev: Math.max(h.rev, Number(t?.row.rev ?? 0)), doc: t ? (JSON.parse(t.text) as DocNode) : emptyDoc() };
  }

  async createPiece(p: Partial<Piece> & { doc?: DocNode }): Promise<Piece> {
    const doc = p.doc ?? emptyDoc();
    const t = now();
    const h: Head = {
      id: newId(),
      title: cut(p.title, 400),
      type: pick(p.type, Object.keys(PIECE_TYPES) as PieceType[], "blog"),
      status: pick(p.status, STATUSES, "Draft"),
      folderId: this.folders.some((f) => f.id === p.folderId) ? p.folderId! : null,
      labels: (await this.ensureLabels(p.labels ?? [])).map((l) => l.name),
      excerpt: excerptOf(doc),
      words: docWords(doc),
      due: p.due ?? null,
      publishedAt: p.publishedAt ?? null,
      createdAt: p.createdAt ?? t,
      updatedAt: p.updatedAt ?? t,
      deletedAt: null,
      dek: cut(p.dek, 1000),
      kicker: cut(p.kicker, 120),
      work: cut(p.work, 300),
      issue: cut(p.issue, 40),
      cover: p.cover ?? null,
      rev: 1,
    };
    await putText(this.store, "texts", h.id, JSON.stringify(doc), { rev: 1 });
    await this.keepHead(h);
    this.indexPiece(h, doc);
    return { ...h, doc };
  }

  /**
   * Saves changes. Text changes carry the revision they started from. If another window saved first,
   * nothing is overwritten and the caller gets the newer copy back.
   */
  async updatePiece(id: string, p: Partial<Piece> & { deleted?: boolean }): Promise<Piece> {
    let cur = this.head(id);
    if (p.doc) {
      if (JSON.stringify(p.doc).length > MAX_DOC)
        throw new ApiError("This piece is too long to save as one. Split it in two.", 400);
      if (Date.now() - (this.wrote.get(id) ?? 0) > 20_000) {
        const latest = (await this.store.get(`pieces/${id}`)) as unknown as Head | null;
        if (latest && latest.rev > cur.rev) this.heads.set(id, (cur = latest));
      }
      if (p.rev !== undefined && p.rev !== cur.rev)
        throw new ApiError("This piece was changed somewhere else.", 409, await this.getPiece(id));
    }
    const h: Head = { ...cur, updatedAt: now() };
    if (p.title !== undefined) h.title = cut(p.title, 400);
    if (p.type !== undefined) h.type = pick(p.type, Object.keys(PIECE_TYPES) as PieceType[], cur.type);
    if (p.status !== undefined) h.status = pick(p.status, STATUSES, cur.status);
    if (p.folderId !== undefined) h.folderId = p.folderId;
    if (p.dek !== undefined) h.dek = cut(p.dek, 1000);
    if (p.kicker !== undefined) h.kicker = cut(p.kicker, 120);
    if (p.work !== undefined) h.work = cut(p.work, 300);
    if (p.issue !== undefined) h.issue = cut(p.issue, 40);
    if (p.cover !== undefined) h.cover = p.cover;
    if (p.due !== undefined) h.due = p.due;
    if (p.publishedAt !== undefined) h.publishedAt = p.publishedAt;
    if (p.labels) h.labels = (await this.ensureLabels(p.labels)).map((l) => l.name).sort();
    if (p.deleted !== undefined) h.deletedAt = p.deleted ? now() : null;
    if (h.status === "Published" && cur.status !== "Published" && !h.publishedAt) h.publishedAt = h.updatedAt.slice(0, 10);
    if (p.doc) {
      h.excerpt = excerptOf(p.doc);
      h.words = docWords(p.doc);
      h.rev = cur.rev + 1;
      await putText(this.store, "texts", id, JSON.stringify(p.doc), { rev: h.rev });
    }
    await this.keepHead(h);
    const full = p.doc ? { ...h, doc: p.doc } : await this.getPiece(id);
    this.indexPiece(h, full.doc);
    return full;
  }

  async erasePiece(id: string): Promise<void> {
    if (!this.head(id).deletedAt) throw new ApiError("Move the piece to the Trash first.", 400);
    for (const v of await this.listVersions(id)) await delText(this.store, "versions", v.id);
    await this.store.del(`versionLists/${id}`);
    for (const r of (await this.reviewsOf(id)).values()) await this.store.del(`reviews/${r.id}`);
    this.reviewCache.delete(id);
    await delText(this.store, "texts", id);
    await this.store.del(`pieces/${id}`);
    this.heads.delete(id);
    this.index?.delete(`piece:${id}`);
    for (const s of this.shelf.values())
      if (s.usedIn.includes(id)) await this.keepShelf({ ...s, usedIn: s.usedIn.filter((x) => x !== id) });
  }

  async append(id: string, savedId: string, highlightId: string): Promise<Piece> {
    const s = this.shelf.get(savedId);
    const hl = s?.highlights.find((x) => x.id === highlightId);
    if (!s || !hl) throw missing("highlight");
    const p = await this.getPiece(id);
    const content = [...(p.doc.content ?? [])];
    const last = content[content.length - 1];
    if (last?.type === "paragraph" && !last.content?.length) content.pop();
    content.push(
      {
        type: "sourceQuote",
        attrs: { savedId, source: s.source, title: s.kind === "Post" ? "" : s.title, url: s.url },
        content: [{ type: "text", text: hl.text }],
      },
      { type: "paragraph" },
    );
    const out = await this.updatePiece(id, { doc: { ...p.doc, content }, rev: p.rev });
    await this.markUsed(savedId, id);
    return out;
  }

  /* ---------- versions ---------- */

  async listVersions(pieceId: string): Promise<VersionMeta[]> {
    return ((await this.store.get(`versionLists/${pieceId}`))?.list as VersionMeta[]) ?? [];
  }
  async saveVersion(pieceId: string, reason: string): Promise<void> {
    const p = await this.getPiece(pieceId);
    const text = JSON.stringify(p.doc);
    const list = await this.listVersions(pieceId);
    if (list[0] && (await getText(this.store, "versions", list[0].id))?.text === text) return;
    const v: VersionMeta = { id: newId(), title: p.title, reason, words: p.words, createdAt: now() };
    await putText(this.store, "versions", v.id, text, { pieceId });
    const { keep, drop } = thin([v, ...list]);
    await this.store.set(`versionLists/${pieceId}`, { id: pieceId, list: keep });
    for (const d of drop) await delText(this.store, "versions", d.id);
  }
  async getVersion(pieceId: string, id: string): Promise<VersionMeta & { doc: DocNode }> {
    const v = (await this.listVersions(pieceId)).find((x) => x.id === id);
    const t = v && (await getText(this.store, "versions", id));
    if (!v || !t) throw missing("version");
    return { ...v, doc: JSON.parse(t.text) as DocNode };
  }
  async restoreVersion(pieceId: string, id: string): Promise<Piece> {
    const v = await this.getVersion(pieceId, id);
    await this.saveVersion(pieceId, "Before restoring an older version");
    return this.updatePiece(pieceId, { doc: v.doc, title: v.title });
  }

  /* ---------- reviews ---------- */

  private async reviewsOf(pieceId: string): Promise<Map<string, ReviewRow>> {
    let m = this.reviewCache.get(pieceId);
    if (!m) {
      const rows = (await this.store.where("reviews", "pieceId", pieceId)) as unknown as ReviewRow[];
      m = new Map(rows.map((r) => [r.review.kind, r]));
      this.reviewCache.set(pieceId, m);
    }
    return m;
  }
  async getReviews(pieceId: string): Promise<{ reviews: Review[]; findings: Finding[] }> {
    const rows = [...(await this.reviewsOf(pieceId)).values()];
    return { reviews: rows.map((r) => r.review), findings: rows.flatMap((r) => r.findings) };
  }
  async addReview(pieceId: string, r: Partial<Review> & { kind: Review["kind"] }, found: CleanFinding[] = []): Promise<string> {
    const id = newId();
    const review: Review = {
      blocks: [],
      headline: "",
      summary: "",
      ratings: [],
      letter: null,
      dropped: 0,
      ...r,
      id,
      pieceId,
      createdAt: now(),
    };
    const findings: Finding[] = found.map((f, ord) => ({
      ...f,
      id: newId(),
      reviewId: id,
      pieceId,
      state: "open",
      finalText: null,
      ord,
    }));
    const row: ReviewRow = { id: `${pieceId}~${r.kind}`, pieceId, review, findings };
    await this.store.set(`reviews/${row.id}`, row as unknown as Row);
    (await this.reviewsOf(pieceId)).set(r.kind, row);
    return id;
  }
  private async rowOf(findingId: string): Promise<{ row: ReviewRow; f: Finding }> {
    for (const m of this.reviewCache.values())
      for (const row of m.values()) {
        const f = row.findings.find((x) => x.id === findingId);
        if (f) return { row, f };
      }
    throw missing("suggestion");
  }
  findingWithBlocks = async (id: string): Promise<{ finding: Finding; blocks: string[] }> => {
    const { row, f } = await this.rowOf(id);
    return { finding: f, blocks: row.review.blocks };
  };
  /** Decisions come in quick bursts, so they're written together a moment later. */
  private async changeFinding(id: string, change: Partial<Finding>): Promise<Finding> {
    const { row, f } = await this.rowOf(id);
    const next = { ...f, ...change };
    row.findings = row.findings.map((x) => (x.id === id ? next : x));
    clearTimeout(this.reviewTimers.get(row.id));
    this.reviewTimers.set(
      row.id,
      setTimeout(() => void this.store.set(`reviews/${row.id}`, row as unknown as Row).catch(() => null), 500),
    );
    return next;
  }
  decide = (id: string, state: FindingState, finalText: string | null) => this.changeFinding(id, { state, finalText });
  async addAlternative(id: string, alt: Alternative): Promise<Finding> {
    const { f } = await this.rowOf(id);
    return this.changeFinding(id, { alternatives: [...f.alternatives, alt].slice(-8) });
  }

  /* ---------- saved ---------- */

  private async keepShelf(s: Shelf): Promise<void> {
    await this.store.set(`saved/${s.id}`, s as unknown as Row);
    this.shelf.set(s.id, s);
  }
  listSaved(): SavedMeta[] {
    return [...this.shelf.values()]
      .map(({ note, highlights, ...m }) => {
        void [note, highlights];
        return { ...m, usedIn: m.usedIn.filter((id) => this.heads.has(id)) };
      })
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  }
  async getSaved(id: string): Promise<Saved> {
    const s = this.shelf.get(id);
    if (!s) throw missing("saved item");
    return {
      ...s,
      usedIn: s.usedIn.filter((x) => this.heads.has(x)),
      text: (await getText(this.store, "savedTexts", id))?.text ?? "",
    };
  }
  /** Saving the same address again adds to the item that's already there and moves it to the top. */
  async saveItem(
    v: Partial<Omit<Saved, "highlights">> & { highlights?: { text: string; at?: string }[] },
  ): Promise<{ saved: Saved; existed: boolean }> {
    const title = cut(v.title, 600).trim();
    if (!title) throw new ApiError("Give it a title.", 400);
    const url = (v.url && cleanUrl(v.url)) || "";
    const marks = (v.highlights ?? [])
      .map((h) => ({ id: newId(), text: cut(h.text, 4000).trim(), at: cut(h.at, 20) }))
      .filter((h) => h.text);
    const labels = (await this.ensureLabels(v.labels ?? [])).map((l) => l.name);
    const old = url ? [...this.shelf.values()].find((s) => s.url === url) : undefined;
    const s: Shelf = old
      ? {
          ...old,
          createdAt: now(),
          image: old.image ?? (v.image ? safeUrl(v.image) : null),
          note: [old.note, cut(v.note, 4000)].filter(Boolean).join("\n"),
          labels: [...new Set([...old.labels, ...labels])].sort(),
          highlights: [...old.highlights, ...marks.filter((h) => !old.highlights.some((x) => x.text === h.text))],
        }
      : {
          id: newId(),
          kind: pick(v.kind, SAVED_KINDS, "Article" as SavedKind),
          title,
          url,
          source: cut(v.source, 200),
          published: cut(v.published, 60),
          image: v.image ? safeUrl(v.image) : null,
          length: cut(v.length, 20),
          labels: labels.sort(),
          usedIn: [],
          createdAt: now(),
          note: cut(v.note, 4000),
          highlights: marks,
        };
    const text = cut(v.text, 300_000);
    if (text && (!old || text.length > ((await getText(this.store, "savedTexts", s.id))?.text.length ?? 0)))
      await putText(this.store, "savedTexts", s.id, text);
    await this.keepShelf(s);
    const saved = await this.getSaved(s.id);
    this.indexSaved(saved);
    return { saved, existed: Boolean(old) };
  }
  async updateSaved(
    id: string,
    p: Partial<Saved> & { addHighlight?: { text: string; at?: string }; removeHighlight?: string },
  ): Promise<Saved> {
    const cur = this.shelf.get(id);
    if (!cur) throw missing("saved item");
    const s = { ...cur };
    if (p.kind) s.kind = pick(p.kind, SAVED_KINDS, s.kind);
    if (p.title?.trim()) s.title = cut(p.title.trim(), 600);
    if (p.source !== undefined) s.source = cut(p.source, 200);
    if (p.published !== undefined) s.published = cut(p.published, 60);
    if (p.image !== undefined) s.image = p.image ? safeUrl(p.image) : null;
    if (p.note !== undefined) s.note = cut(p.note, 4000);
    if (p.labels) s.labels = (await this.ensureLabels(p.labels)).map((l) => l.name).sort();
    if (p.addHighlight?.text.trim())
      s.highlights = [
        ...s.highlights,
        { id: newId(), text: cut(p.addHighlight.text.trim(), 4000), at: cut(p.addHighlight.at, 20) },
      ];
    if (p.removeHighlight) s.highlights = s.highlights.filter((h) => h.id !== p.removeHighlight);
    if (p.text !== undefined) await putText(this.store, "savedTexts", id, cut(p.text, 300_000));
    await this.keepShelf(s);
    const saved = await this.getSaved(id);
    this.indexSaved(saved);
    return saved;
  }
  async deleteSaved(id: string): Promise<void> {
    await this.store.del(`saved/${id}`);
    await delText(this.store, "savedTexts", id);
    this.shelf.delete(id);
    this.index?.delete(`saved:${id}`);
  }
  async markUsed(savedId: string, pieceId: string): Promise<void> {
    const s = this.shelf.get(savedId);
    if (s && !s.usedIn.includes(pieceId)) await this.keepShelf({ ...s, usedIn: [...s.usedIn, pieceId] });
  }

  /* ---------- research ---------- */

  async keepResearch(r: ResearchRow): Promise<void> {
    await this.store.set(`research/${r.id}`, r as unknown as Row);
    this.runs.set(r.id, r);
  }
  findResearch(id: string): ResearchRow {
    const r = this.runs.get(id) ?? [...this.runs.values()].find((x) => x.jobId === id);
    if (!r) throw missing("research");
    return r;
  }
  async deleteResearch(id: string): Promise<void> {
    const r = this.findResearch(id);
    await this.store.del(`research/${r.id}`);
    this.runs.delete(r.id);
  }

  /* ---------- search ---------- */

  private async entries(): Promise<Map<string, Entry>> {
    if (!this.index) {
      const [texts, savedTexts] = await Promise.all([allTexts(this.store, "texts"), allTexts(this.store, "savedTexts")]);
      this.index = new Map();
      for (const h of this.heads.values()) {
        const t = texts.get(h.id);
        this.indexPiece(h, t ? (JSON.parse(t) as DocNode) : emptyDoc());
      }
      for (const s of this.shelf.values()) this.indexSaved({ ...s, text: savedTexts.get(s.id) ?? "" });
    }
    return this.index;
  }
  private indexPiece(h: Head, doc: DocNode): void {
    this.index?.set(`piece:${h.id}`, { kind: "piece", ref: h.id, title: h.title, body: docText(doc) });
  }
  private indexSaved(s: Saved): void {
    const body = [...s.highlights.map((h) => h.text), s.note, s.text].filter(Boolean).join("\n");
    this.index?.set(`saved:${s.id}`, { kind: "saved", ref: s.id, title: `${s.title} ${s.source}`, body });
  }
  async search(q: string): Promise<Hit[]> {
    return search([...(await this.entries()).values()], q);
  }
  async matchSaved(text: string, limit = 8): Promise<Hit[]> {
    return match(
      [...(await this.entries()).values()].filter((e) => e.kind === "saved"),
      text,
      limit,
    );
  }

  /** Waits for decisions that haven't been written yet. */
  async settle(): Promise<void> {
    for (const [key, t] of this.reviewTimers) {
      clearTimeout(t);
      for (const m of this.reviewCache.values())
        for (const row of m.values()) if (row.id === key) await this.store.set(`reviews/${key}`, row as unknown as Row);
    }
    this.reviewTimers.clear();
  }
}

/** Keeps the newest versions, then one a day for older ones, so years of work don't fill the storage. */
export function thin(list: VersionMeta[]): { keep: VersionMeta[]; drop: VersionMeta[] } {
  const keep: VersionMeta[] = [];
  const drop: VersionMeta[] = [];
  const days = new Set<string>();
  for (const [i, v] of list.entries()) {
    const day = v.createdAt.slice(0, 10);
    const stays = i < 12 || (!days.has(day) && keep.length < KEEP_VERSIONS);
    days.add(day);
    (stays ? keep : drop).push(v);
  }
  return { keep, drop };
}
