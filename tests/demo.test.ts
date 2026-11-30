import { afterEach, describe, expect, it, vi } from "vitest";
import { api, server } from "@/components/api";
import { openDemo } from "@/components/demo-studio";
import { setLocal } from "@/components/local";
import type { Bootstrap, Job, Piece, Review, Saved } from "@/lib/types";

/** The web version's demo. Any request to the server while it's open is a failure. */
const network = () => {
  const f = vi.fn(() => Promise.resolve(Response.json({ fromServer: true })));
  vi.stubGlobal("fetch", f);
  return f;
};
afterEach(() => {
  setLocal(null);
  vi.unstubAllGlobals();
});

describe("the demo on the web", () => {
  it("answers every screen without asking the server", async () => {
    const net = network();
    setLocal(await openDemo());
    const boot = await api<Bootstrap>("/api/bootstrap");
    expect([boot.demo, boot.started, boot.samples, boot.pieces.length, boot.saved.length]).toEqual([true, false, false, 19, 12]);
    const first = boot.pieces.find((p) => p.title === "The Second Act Problem")!;
    const p = await api<Piece>(`/api/pieces/${first.id}`);
    expect((await api<{ reviews: Review[] }>(`/api/pieces/${p.id}/reviews`)).reviews).toHaveLength(9);
    const saved = await api<Piece>(`/api/pieces/${p.id}`, {
      method: "PATCH",
      body: { title: "Changed", doc: p.doc, rev: p.rev },
    });
    expect([saved.title, saved.rev]).toEqual(["Changed", p.rev + 1]);
    await expect(api(`/api/pieces/${p.id}`, { method: "PATCH", body: { doc: p.doc, rev: 1 } })).rejects.toMatchObject({
      status: 409,
    });
    const link = await api<{ saved: Saved }>("/api/saved", { body: { fetch: "example.com/a-page", title: "A page" } });
    expect(link.saved.title).toBe("A page");
    expect(await api<unknown[]>("/api/search?q=harbormaster")).not.toHaveLength(0);
    await api(`/api/pieces/${p.id}`, { method: "PATCH", body: { deleted: true } });
    await api(`/api/pieces/${p.id}`, { method: "DELETE" });
    await api("/api/settings", { method: "PATCH", body: { byline: "Nobody" } });
    expect(net).not.toHaveBeenCalled();
  });
  it("forgets everything when it's opened again", async () => {
    setLocal(await openDemo());
    const mine = await api<Piece>("/api/pieces", { body: { title: "Mine", type: "blog" } });
    setLocal(await openDemo());
    await expect(api(`/api/pieces/${mine.id}`)).rejects.toMatchObject({ status: 404 });
    expect((await api<Bootstrap>("/api/bootstrap")).pieces).toHaveLength(19);
  });
  it("says that Claude doesn't run there, and where finished reviews are", async () => {
    const net = network();
    setLocal(await openDemo());
    const { pieces } = await api<Bootstrap>("/api/bootstrap");
    for (const body of [
      { kind: "review", pieceId: pieces[0].id, desk: "copy" },
      { kind: "research", question: "Why do harbors freeze?" },
    ])
      await expect(api<Job>("/api/jobs", { body })).rejects.toThrow(/Second Act Problem/);
    expect((await api<Bootstrap>("/api/bootstrap")).jobs).toEqual([]);
    expect((await api<Bootstrap>("/api/bootstrap")).research).toHaveLength(1);
    expect(net).not.toHaveBeenCalled();
  });
  it("can't make tokens, start the studio, or touch samples on the server", async () => {
    const net = network();
    setLocal(await openDemo());
    for (const [method, path] of [
      ["POST", "/api/tokens"],
      ["POST", "/api/start"],
      ["DELETE", "/api/samples"],
    ])
      await expect(api(path, { method })).rejects.toMatchObject({ status: 404 });
    expect(net).not.toHaveBeenCalled();
  });
  it("hands over only what was written, and nothing twice after a failure", async () => {
    const demo = await openDemo();
    setLocal(demo);
    const { pieces } = await api<Bootstrap>("/api/bootstrap");
    await api(`/api/pieces/${pieces[0].id}`, { method: "PATCH", body: { title: "Edited sample" } });
    for (const title of ["One", "Two", "Three"]) await api("/api/pieces", { body: { title, type: "blog" } });
    const thrown = await api<Piece>("/api/pieces", { body: { title: "Thrown away", type: "blog" } });
    await api(`/api/pieces/${thrown.id}`, { method: "PATCH", body: { deleted: true } });
    expect(demo.mine().sort()).toEqual(["One", "Three", "Two"]);

    const kept: string[] = [];
    const done = new Set<string>();
    let fail = true;
    const keep = async (p: { title: string }) => {
      if (kept.length === 1 && fail) throw new Error("Offline");
      kept.push(p.title);
    };
    await expect(demo.bring(keep, done)).rejects.toThrow("Offline");
    fail = false;
    await demo.bring(keep, done);
    expect(kept.sort()).toEqual(["One", "Three", "Two"]);
    expect(done.size).toBe(3);
  });
  it("makes a zip in the window", async () => {
    const demo = await openDemo();
    expect(Buffer.from(await demo.zip()).includes("pieces/criticism/television/the-second-act-problem.md")).toBe(true);
  });
});

describe("the real studio on the web", () => {
  it("always asks the server", async () => {
    const net = network();
    expect(await api("/api/bootstrap")).toEqual({ fromServer: true });
    setLocal(await openDemo());
    expect(await server("/api/start", { method: "POST" })).toEqual({ fromServer: true });
    expect(net).toHaveBeenCalledTimes(2);
  });
});
