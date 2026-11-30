import { describe, expect, it } from "vitest";
import { bring, demoStudio, ownPieces } from "@/lib/local/demo";
import { exportZip } from "@/lib/local/export";
import { Jobs } from "@/lib/local/jobs";
import { answer, type Backend } from "@/lib/local/routes";
import { match, search } from "@/lib/local/search";
import { allTexts, delText, getText, MemoryStore, putText, type Row } from "@/lib/local/store";
import { Studio, thin } from "@/lib/local/studio";
import { Claude, salvage, tidy } from "@/native/claude";
import { ClaudeStore, type Db } from "@/native/claude-store";
import type { DocNode } from "@/lib/doc/model";
import type { Bootstrap, Finding, Piece, Review, Saved, VersionMeta } from "@/lib/types";

const doc = (...texts: string[]): DocNode => ({
  type: "doc",
  content: texts.map((t) => ({ type: "paragraph", content: [{ type: "text", text: t }] })),
});
const fresh = async (store = new MemoryStore(), sample: unknown = null) => {
  const studio = new Studio(store, false);
  await studio.load();
  const claude = new Claude(sample as never, null);
  const b: Backend = { studio, claude, jobs: new Jobs(studio, claude) };
  return {
    b,
    studio,
    store,
    call: <T>(m: string, p: string, body: object = {}) => answer(b, m, `/api/${p}`, body as Row) as Promise<T>,
  };
};
const finished = async (b: Backend) => {
  for (let i = 0; i < 200 && b.jobs.active().length; i++) await new Promise((r) => setTimeout(r, 5));
};

/** Behaves like Claude storage, including its limits. */
class FakeDb implements Db {
  docs = new Map<string, Row>();
  fails: string[] = [];
  writing = new Set<string>();
  overlaps = 0;
  private trip() {
    const code = this.fails.shift();
    if (code) throw { code, message: "" };
  }
  doc = (path: string) => {
    if (path.split("/").length % 2) throw new TypeError("odd path");
    if (!/^[\w\-.~:@+/]+$/.test(path)) throw new TypeError("bad path");
    return {
      get: async () => {
        this.trip();
        const d = this.docs.get(path);
        return { exists: Boolean(d), data: () => d };
      },
      set: async (data: Row) => {
        if (this.writing.has(path)) this.overlaps++;
        this.writing.add(path);
        await new Promise((r) => setTimeout(r, 1));
        this.writing.delete(path);
        this.trip();
        if (new TextEncoder().encode(JSON.stringify(data)).length > 256 * 1024) throw { code: "invalid_argument", message: "" };
        this.docs.set(path, Object.freeze(JSON.parse(JSON.stringify(data)) as Row));
      },
      delete: async () => void this.docs.delete(path),
    };
  };
  collection = (name: string) => {
    const make = (filters: [string, string, unknown][], order: string | null, n: number) => ({
      where: (f: string, op: string, v: unknown) => make([...filters, [f, op, v]], order, n),
      orderBy: (f: string) => make(filters, f, n),
      limit: (k: number) => make(filters, order, k),
      get: async () => {
        this.trip();
        const rows = [...this.docs.entries()]
          .filter(([p]) => p.slice(0, p.lastIndexOf("/")) === name)
          .map(([, d]) => d)
          .filter((d) => filters.every(([f, op, v]) => (op === "==" ? d[f] === v : String(d[f]) > String(v))))
          .sort((a, b) => (order ? String(a[order]).localeCompare(String(b[order])) : 0))
          .slice(0, n);
        return { docs: rows.map((d) => ({ exists: true, data: () => d })) };
      },
      onSnapshot: () => () => undefined,
    });
    return make([], null, 1000);
  };
}

describe("the app's storage", () => {
  it("splits long text and puts it back together", async () => {
    const db = new FakeDb();
    const s = new ClaudeStore(db);
    const long = "漢字 and words. ".repeat(40_000);
    await putText(s, "texts", "a", long, { rev: 3 });
    await putText(s, "texts", "b", "short");
    expect((await getText(s, "texts", "a"))!.text).toBe(long);
    expect((await getText(s, "texts", "a"))!.row.rev).toBe(3);
    expect([...(await allTexts(s, "texts")).entries()].map(([k, v]) => [k, v.length])).toEqual([
      ["a", long.length],
      ["b", 5],
    ]);
    await delText(s, "texts", "a");
    expect([...db.docs.keys()]).toEqual(["texts/b"]);
  });
  it("reads every page of a collection", async () => {
    const db = new FakeDb();
    const s = new ClaudeStore(db);
    for (let i = 0; i < 450; i++) await s.set(`pieces/p${i}`, { id: `p${i}` });
    expect(await s.all("pieces")).toHaveLength(450);
  });
  it("tries again when storage is briefly busy, and says so plainly when it's full", async () => {
    const db = new FakeDb();
    const s = new ClaudeStore(db);
    db.fails = ["unavailable"];
    await s.set("studio/main", { id: "main" });
    expect(await s.get("studio/main")).toEqual({ id: "main" });
    db.fails = ["quota_exceeded"];
    await expect(s.set("studio/main", { id: "main" })).rejects.toThrow(/full/);
  });
  it("never writes one document twice at once", async () => {
    const db = new FakeDb();
    const s = new ClaudeStore(db);
    await Promise.all(Array.from({ length: 8 }, (_, i) => s.set("studio/settings", { id: "settings", i })));
    expect(db.overlaps).toBe(0);
    expect(await s.get("studio/settings")).toEqual({ id: "settings", i: 7 });
  });
});

describe("the app's studio, on Claude storage", () => {
  it("keeps everything between openings", async () => {
    const db = new FakeDb();
    const one = new Studio(new ClaudeStore(db), false);
    await one.load();
    const f = await one.createFolder("Essays", null);
    const p = await one.createPiece({ title: "First", type: "criticism", folderId: f.id, labels: ["#Endings"] });
    await one.updatePiece(p.id, { doc: doc("Hello there."), rev: 1 });
    await one.saveItem({
      title: "A source",
      url: "https://example.com/a?utm_source=x",
      highlights: [{ text: "Worth keeping" }],
      text: "Long text",
    });
    await one.patchSettings({ byline: "Sam", house: ["No exclamation marks"] });

    const two = new Studio(new ClaudeStore(db), false);
    await two.load();
    const o = two.overview();
    expect(o.pieces.map((x) => [x.title, x.labels, x.words, x.folderId])).toEqual([["First", ["endings"], 2, f.id]]);
    expect((await two.getPiece(p.id)).doc).toEqual(doc("Hello there."));
    expect(o.saved[0].url).toBe("https://example.com/a");
    expect((await two.getSaved(o.saved[0].id)).highlights[0].text).toBe("Worth keeping");
    expect(o.settings.house).toEqual(["No exclamation marks"]);
  });
  it("won't let an old window overwrite a newer one", async () => {
    const db = new FakeDb();
    const a = new Studio(new ClaudeStore(db), false);
    await a.load();
    const p = await a.createPiece({ title: "T" });
    const b = new Studio(new ClaudeStore(db), false);
    await b.load();
    await a.updatePiece(p.id, { doc: doc("from a"), rev: 1 });
    await expect(b.updatePiece(p.id, { doc: doc("from b"), rev: 1 })).rejects.toMatchObject({ status: 409 });
    expect((await b.getPiece(p.id)).doc).toEqual(doc("from a"));
  });
  it("keeps versions, skips copies, and restores", async () => {
    const { studio } = await fresh();
    const p = await studio.createPiece({ title: "T", doc: doc("one") });
    await studio.saveVersion(p.id, "Saved by you");
    await studio.saveVersion(p.id, "Saved by you");
    expect(await studio.listVersions(p.id)).toHaveLength(1);
    await studio.updatePiece(p.id, { doc: doc("two"), rev: 1 });
    const back = await studio.restoreVersion(p.id, (await studio.listVersions(p.id))[0].id);
    expect(back.doc).toEqual(doc("one"));
    expect((await studio.listVersions(p.id)).map((v) => v.reason)).toEqual(["Before restoring an older version", "Saved by you"]);
  });
  it("thins old versions to one a day, and never the newest", () => {
    const at = (d: number, n: number): VersionMeta => ({
      id: `${d}-${n}`,
      title: "",
      reason: "",
      words: 0,
      createdAt: new Date(Date.UTC(2026, 0, 100 - d, 12, 0, -n)).toISOString(),
    });
    const list = Array.from({ length: 60 }, (_, d) => [at(d, 0), at(d, 1), at(d, 2)]).flat();
    const { keep, drop } = thin(list);
    expect(keep.slice(0, 12)).toEqual(list.slice(0, 12));
    expect(keep).toHaveLength(30);
    expect(keep.length + drop.length).toBe(180);
  });
  it("erases only from the Trash, and leaves nothing behind", async () => {
    const db = new FakeDb();
    const s = new Studio(new ClaudeStore(db), false);
    await s.load();
    const p = await s.createPiece({ title: "T", doc: doc("x") });
    await s.saveVersion(p.id, "Saved by you");
    await s.addReview(p.id, { kind: "copy" });
    await expect(s.erasePiece(p.id)).rejects.toThrow(/Trash/);
    await s.updatePiece(p.id, { deleted: true });
    await s.erasePiece(p.id);
    expect([...db.docs.keys()].filter((k) => !k.startsWith("studio/"))).toEqual([]);
  });
  it("answers everything the screens ask for", async () => {
    const { call } = await fresh();
    const p = await call<Piece>("POST", "pieces", { title: "T", type: "blog", doc: doc("The harbor froze.") });
    const { saved } = await call<{ saved: Saved }>("POST", "saved", { fetch: "example.com/why-harbors-freeze" });
    expect([saved.title, saved.source, saved.kind]).toEqual(["Why harbors freeze", "example.com", "Article"]);
    const s2 = await call<Saved>("PATCH", `saved/${saved.id}`, { addHighlight: { text: "Cold air settles." } });
    const added = await call<Piece>("POST", `pieces/${p.id}/append`, { savedId: saved.id, highlightId: s2.highlights[0].id });
    expect(added.doc.content!.map((n) => n.type)).toEqual(["paragraph", "sourceQuote", "paragraph"]);
    const boot = await call<Bootstrap>("GET", "bootstrap");
    expect(boot.saved[0].usedIn).toEqual([p.id]);
    expect([boot.started, boot.demo, boot.samples, boot.signIn, boot.claude.mode]).toEqual([true, false, false, false, "app"]);
    expect(await call("GET", "search?q=harb")).toHaveLength(2);
    await expect(call("POST", "start")).rejects.toMatchObject({ status: 404 });
    await expect(call("POST", "saved", { fetch: "javascript:alert(1)" })).rejects.toMatchObject({ status: 400 });
  });
  it("makes a zip with pictures left out gracefully", async () => {
    const { studio } = await fresh();
    await studio.createPiece({ title: "My Piece", doc: doc("Words.") });
    expect(Buffer.from(await exportZip(studio)).includes("pieces/my-piece.md")).toBe(true);
  });
});

describe("the demo", () => {
  it("is a full studio that touches no storage", async () => {
    const { studio, ids } = await demoStudio();
    const o = studio.overview();
    expect([o.pieces.length, o.saved.length, o.folders.length, o.research.length]).toEqual([19, 12, 6, 1]);
    expect(studio.demo).toBe(true);
    const first = o.pieces.find((p) => p.title === "The Second Act Problem")!;
    const r = await studio.getReviews(first.id);
    expect([r.reviews.length, r.findings.length]).toEqual([9, 51]);
    expect(ids.size).toBe(31);
    expect(o.pieces[0].updatedAt.slice(0, 10)).toBe(new Date().toISOString().slice(0, 10));
  });
  it("leaves every sample behind, and brings only what you wrote", async () => {
    const { studio: demo, ids } = await demoStudio();
    const mine = await demo.createPiece({ title: "Mine", doc: doc("Really mine.") });
    await demo.updatePiece(demo.listPieces().find((p) => ids.has(p.id))!.id, { title: "Edited sample" });
    expect(ownPieces(demo, ids)).toEqual(["Mine"]);
    const db = new FakeDb();
    const live = new Studio(new ClaudeStore(db), false);
    await live.load();
    const done = new Set<string>();
    await bring(demo, (p) => live.createPiece(p), ids, done);
    expect([...done]).toEqual([mine.id]);
    expect(live.listPieces().map((p) => p.title)).toEqual(["Mine"]);
    expect(live.listPieces()[0].id).not.toBe(mine.id);
    expect(live.overview().saved).toEqual([]);
    expect(live.overview().folders).toEqual([]);
    expect(JSON.stringify([...db.docs.values()])).not.toMatch(/Second Act|Long Harbor/);
  });
});

describe("asking Claude", () => {
  const F = (o: Omit<Partial<Finding>, "block"> & { joins_to?: unknown; block?: unknown }) => ({
    category: "Mechanics and style",
    rating: "Must fix",
    tone: "error",
    label: "Spelling",
    why: "Misspelled.",
    block: 0,
    quote: "recieved",
    action: "replace",
    text: "received",
    ...o,
  });
  it("reviews a piece and keeps only changes that fit", async () => {
    const asked: string[] = [];
    const sample = {
      json: async (p: string) => (
        asked.push(p),
        {
          summary: "One error.",
          findings: [F({}), F({ quote: "not there" }), F({ block: "0", quote: "letter", text: "note" }), { junk: true }],
        }
      ),
    };
    const { b, studio, call } = await fresh(new MemoryStore(), sample);
    const p = await studio.createPiece({ title: "T", doc: doc("She recieved the letter.") });
    const job = await call<{ status: string; runner: string; id: string }>("POST", "jobs", {
      kind: "review",
      pieceId: p.id,
      desk: "copy",
    });
    expect([job.status, job.runner]).toEqual(["running", "app"]);
    await finished(b);
    const r = await call<{ reviews: Review[]; findings: Finding[] }>("GET", `pieces/${p.id}/reviews`);
    expect(r.findings.map((f) => f.quote)).toEqual(["recieved", "letter"]);
    expect(r.reviews[0].dropped).toBe(1);
    expect(asked[0]).toContain("[0] She recieved the letter.");
    expect(asked[0]).toContain("COPY EDIT");
    expect((await call<VersionMeta[]>("GET", `pieces/${p.id}/versions`))[0].reason).toBe("Before the Copy edit review");
  });
  it("keeps what was finished when an answer is cut short", () => {
    const text = `{"summary":"Good \\"start\\".","findings":[${JSON.stringify(F({ why: "a } brace" }))},${JSON.stringify(F({ quote: "x" }))},{"category":"Mech`;
    const got = salvage(text) as { summary: string; findings: unknown[] };
    expect([got.summary, got.findings.length]).toEqual(['Good "start".', 2]);
    expect(salvage("I can't do that.")).toBeNull();
  });
  it("puts small slips right", () => {
    const t = tidy("review", { findings: [F({ block: "2", joins_to: "3" }), "nonsense"] }) as {
      summary: string;
      findings: { block: number; joins_to: number; alternatives: unknown[] }[];
    };
    expect(t.findings).toHaveLength(1);
    expect([t.summary, t.findings[0].block, t.findings[0].joins_to, t.findings[0].alternatives]).toEqual(["", 2, 3, []]);
  });
  it("says what went wrong", async () => {
    const { b, studio, call } = await fresh(new MemoryStore(), { json: async () => Promise.reject({ code: "rate_limited" }) });
    const p = await studio.createPiece({ doc: doc("Words.") });
    const job = await call<{ id: string }>("POST", "jobs", { kind: "report", pieceId: p.id });
    await finished(b);
    expect(await call("GET", `jobs/${job.id}`)).toMatchObject({ status: "error", error: expect.stringMatching(/limit/) });
  });
  it("explains that web research needs the installed app", async () => {
    const { b, call } = await fresh(new MemoryStore(), { json: async () => ({}) });
    const job = await call<{ id: string }>("POST", "jobs", { kind: "research", question: "Why do harbors freeze?" });
    await finished(b);
    expect(await call("GET", `research/${job.id}`)).toMatchObject({
      status: "error",
      error: expect.stringMatching(/installed app/),
    });
  });
  it("drops a canceled request's answer", async () => {
    let release = () => {};
    const sample = { json: () => new Promise((r) => (release = () => r({ summary: "", findings: [F({})] }))) };
    const { b, studio, call } = await fresh(new MemoryStore(), sample);
    const p = await studio.createPiece({ doc: doc("She recieved it.") });
    const job = await call<{ id: string }>("POST", "jobs", { kind: "review", pieceId: p.id, desk: "copy" });
    await new Promise((r) => setTimeout(r, 20));
    await call("DELETE", `jobs/${job.id}`);
    release();
    await new Promise((r) => setTimeout(r, 20));
    expect((await studio.getReviews(p.id)).reviews).toEqual([]);
    expect(b.jobs.active()).toEqual([]);
  });
  it("decides suggestions", async () => {
    const { studio, call, store } = await fresh();
    const p = await studio.createPiece({ doc: doc("x") });
    await studio.addReview(p.id, { kind: "copy" }, [
      {
        desk: "copy",
        category: "c",
        rating: "Must fix",
        label: "l",
        why: "",
        tone: "error",
        block: 0,
        joinsTo: null,
        quote: "x",
        action: "replace",
        text: "y",
        alternatives: [],
        scale: null,
        savedId: null,
      },
    ]);
    const { findings } = await studio.getReviews(p.id);
    await call("PATCH", `findings/${findings[0].id}`, { state: "accepted", finalText: "y" });
    await studio.settle();
    expect(((await store.get(`reviews/${p.id}~copy`))!.findings as Finding[])[0]).toMatchObject({
      state: "accepted",
      finalText: "y",
    });
  });
});

describe("search", () => {
  const e = [
    { kind: "piece" as const, ref: "1", title: "What the Camera Forgives", body: "A close-up is a promise." },
    { kind: "piece" as const, ref: "2", title: "The Second Act", body: "It asks for forgiveness in the harbor." },
    { kind: "saved" as const, ref: "3", title: "Harbors", body: "Ice and salt and money without end." },
  ];
  it("needs every word, and finds one still being typed", () => {
    expect(search(e, "forgiv").map((h) => h.ref)).toEqual(["1", "2"]);
    expect(search(e, "forgiveness harbor").map((h) => h.ref)).toEqual(["2"]);
    expect(search(e, "zebra")).toEqual([]);
    expect(search(e, "harbor")[0].snippet + search(e, "harbor")[1].snippet).toContain("\x02harbor\x03");
  });
  it("matches on uncommon words only", () => {
    expect(match(e, "The harbor, without any of them.").map((h) => h.ref)).toEqual(["3", "2"]);
    expect(match(e, "without and the with")).toEqual([]);
  });
});
