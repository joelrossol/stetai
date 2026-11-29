"use client";

import type { Editor } from "@tiptap/react";
import { useEditorState } from "@tiptap/react";
import { useEffect, useState } from "react";
import type { DocNode } from "@/lib/doc/model";
import { toHtml } from "@/lib/doc/export";
import type { Job, Piece, Review, Saved, SavedMeta, SourcePick, VersionMeta } from "@/lib/types";
import { deepLink, safeUrl } from "@/lib/url";
import { api } from "../api";
import { JobNotice } from "../jobs";
import { go } from "../router";
import { fail, say, useStore } from "../store";
import { clock, Dialog, IconButton, Wait, when } from "../ui";
import { insertQuote } from "./insert";

interface Match {
  id: string;
  kind: SavedMeta["kind"];
  title: string;
  source: string;
  url: string;
  highlights: { id: string; text: string; at: string }[];
  snippet: string;
}

interface SourcesOut {
  claim: string;
  verdict: string;
  note: string;
  picks: SourcePick[];
}

/** Finds saved items that fit the paragraph being written, as it's being written. */
export function LibraryPanel({
  editor,
  pieceId,
  claim,
  onClearClaim,
}: {
  editor: Editor;
  pieceId: string;
  claim: string | null;
  onClearClaim: () => void;
}) {
  const boot = useStore((s) => s.boot)!;
  const { ask, takeSaved } = useStore.getState();
  const here = useEditorState({ editor, selector: ({ editor: e }) => e.state.selection.$from.parent.textContent });
  const [matches, setMatches] = useState<Match[]>([]);
  const [q, setQ] = useState("");
  const [found, setFound] = useState<SourcesOut | null>(null);
  const text = claim ?? here;

  useEffect(() => {
    if (text.length < 20) return;
    let on = true;
    const t = setTimeout(
      () =>
        api<Match[]>("/api/match", { body: { text: text.slice(0, 20_000) } })
          .then((r) => on && setMatches(r))
          .catch(() => null),
      450,
    );
    return () => {
      on = false;
      clearTimeout(t);
    };
  }, [text]);

  useEffect(() => {
    const on = (e: Event) => {
      const j = (e as CustomEvent<Job>).detail;
      if (j.kind === "sources" && j.pieceId === pieceId) setFound(j.output as SourcesOut);
    };
    window.addEventListener("stet-job", on);
    return () => window.removeEventListener("stet-job", on);
  }, [pieceId]);

  const used = async (id: string) => {
    const s = boot.saved.find((x) => x.id === id);
    await api(`/api/saved/${id}/use`, { body: { pieceId } }).catch(() => null);
    if (s && !s.usedIn.includes(pieceId))
      useStore.getState().patchBoot({
        saved: useStore.getState().boot!.saved.map((x) => (x.id === id ? { ...x, usedIn: [...x.usedIn, pieceId] } : x)),
      });
  };
  const quote = (m: Pick<Match, "id" | "title" | "source" | "url" | "kind">, t: string) => {
    insertQuote(editor, m, t);
    void used(m.id);
    say("Quote added with its source");
  };
  /** Links the words that are selected, or puts the source's name in if nothing is. */
  const link = (m: { id: string | null; title: string; url: string }) => {
    const url = safeUrl(m.url);
    if (!url) return say("That item has no web address.");
    if (editor.state.selection.empty) {
      // Finds the claim again, since clicking here moved the selection.
      let at: { from: number; to: number } | null = null;
      if (claim)
        editor.state.doc.descendants((n, pos) => {
          if (!n.isTextblock || at) return !at;
          const i = n.textContent.indexOf(claim);
          if (i >= 0) at = { from: pos + 1 + i, to: pos + 1 + i + claim.length };
          return false;
        });
      if (!at) return say("Select the words you want to link first.");
      editor.commands.setTextSelection(at);
    }
    editor.chain().focus().setLink({ href: url }).run();
    if (m.id) void used(m.id);
    say("Linked");
  };
  const keep = async (p: SourcePick) => {
    try {
      const { saved } = await api<{ saved: Saved }>("/api/saved", {
        body: { kind: p.kind, title: p.title, url: p.url, source: p.publisher, highlights: p.quote ? [{ text: p.quote }] : [] },
      });
      takeSaved(saved);
      setFound((f) => f && { ...f, picks: f.picks.map((x) => (x === p ? { ...x, savedId: saved.id } : x)) });
      say("Saved to your library");
    } catch (e) {
      fail(e);
    }
  };
  const job = boot.jobs.find((j) => j.kind === "sources" && j.pieceId === pieceId);
  const low = q.trim().toLowerCase();
  const rest = boot.saved
    .filter((s) => !low || `${s.title} ${s.source} ${s.labels.join(" ")}`.toLowerCase().includes(low))
    .slice(0, 12);

  return (
    <>
      {claim && (
        <div className="blk">
          <h3>
            Sources for your highlight
            <IconButton icon="x" label="Clear" className="mini" onClick={onClearClaim} />
          </h3>
          <p className="claim">{claim.length > 260 ? `${claim.slice(0, 257)}…` : claim}</p>
          {job ? (
            <JobNotice job={job} />
          ) : found && found.claim === claim ? (
            <>
              <p>
                <b className="med">{found.verdict}.</b> {found.note}
              </p>
              {found.picks.map((p, i) => (
                <div
                  key={i}
                  className={`src ${p.role.startsWith("Strongest") ? "ev" : p.role.startsWith("Best case") ? "ag" : "qu"}`}
                >
                  <span className="kind">{p.role}</span>
                  <h4>
                    {p.url ? (
                      <a href={deepLink(p.url, p.quote)} target="_blank" rel="noopener noreferrer">
                        {p.title}
                      </a>
                    ) : (
                      p.title
                    )}
                  </h4>
                  <p className="fr">
                    {p.publisher} · {p.kind}
                  </p>
                  {p.quote && <blockquote>“{p.quote}”</blockquote>}
                  <div className="acts">
                    {p.url && (
                      <button
                        className="txt"
                        onClick={() => link({ id: p.savedId, title: p.title, url: deepLink(p.url, p.quote) })}
                      >
                        Link
                      </button>
                    )}
                    {p.savedId ? (
                      <button className="txt" onClick={() => go(`/saved/${p.savedId}`)}>
                        Open
                      </button>
                    ) : (
                      <button className="txt" onClick={() => void keep(p)}>
                        Save
                      </button>
                    )}
                  </div>
                </div>
              ))}
              <p className="muted small">Open a source before you rely on it.</p>
            </>
          ) : (
            <button className="pill line" onClick={() => void ask({ kind: "sources", pieceId, claim: claim.slice(0, 2000) })}>
              Search the web with Claude
            </button>
          )}
        </div>
      )}
      <div className="blk">
        <h3>{claim ? "From your library" : "Fits this paragraph"}</h3>
        {text.length < 20 || matches.length === 0 ? (
          <p className="muted">
            {boot.saved.length === 0 ? "Things you save will be matched to what you write." : "Nothing saved matches yet."}
          </p>
        ) : (
          matches.map((m) => (
            <div key={m.id} className="src">
              <h4>
                <button onClick={() => go(`/saved/${m.id}`)}>{m.title}</button>
              </h4>
              <p className="fr">
                {m.source} · {m.kind}
              </p>
              {m.highlights.length ? (
                m.highlights.slice(0, 2).map((h) => (
                  <div key={h.id}>
                    <blockquote>“{h.text}”</blockquote>
                    <div className="acts">
                      <button className="txt" onClick={() => quote(m, h.text)}>
                        Insert quote
                      </button>
                      <button className="txt" onMouseDown={(e) => e.preventDefault()} onClick={() => link(m)}>
                        Link
                      </button>
                    </div>
                  </div>
                ))
              ) : (
                <>
                  <p className="fr">{m.snippet}</p>
                  <div className="acts">
                    <button className="txt" onMouseDown={(e) => e.preventDefault()} onClick={() => link(m)}>
                      Link
                    </button>
                  </div>
                </>
              )}
            </div>
          ))
        )}
      </div>
      {boot.saved.length > 0 && (
        <div className="blk">
          <h3>Everything saved</h3>
          <input
            className="field"
            placeholder="Filter"
            aria-label="Filter saved items"
            value={q}
            onChange={(e) => setQ(e.target.value)}
          />
          {rest.map((s) => (
            <div key={s.id} className="src mini">
              <h4>
                <button onClick={() => go(`/saved/${s.id}`)}>{s.title}</button>
              </h4>
              <p className="fr">
                {s.source} · {s.kind}
              </p>
              <div className="acts">
                <button className="txt" onMouseDown={(e) => e.preventDefault()} onClick={() => link(s)}>
                  Link
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
    </>
  );
}

export function VersionsPanel({ piece }: { piece: Piece }) {
  const { flush, replacePiece } = useStore.getState();
  const [list, setList] = useState<VersionMeta[] | null>(null);
  const [view, setView] = useState<(VersionMeta & { doc: DocNode }) | null>(null);
  useEffect(() => {
    const read = () => api<VersionMeta[]>(`/api/pieces/${piece.id}/versions`).then(setList).catch(fail);
    void read();
    const on = () => void read();
    window.addEventListener("stet-version", on);
    return () => window.removeEventListener("stet-version", on);
  }, [piece.id]);
  const restore = async (v: VersionMeta) => {
    try {
      await flush(piece.id);
      replacePiece(await api<Piece>(`/api/pieces/${piece.id}/versions/${v.id}`, { method: "POST" }));
      setView(null);
      setList(await api<VersionMeta[]>(`/api/pieces/${piece.id}/versions`));
      say("Restored. What you had is kept as a version.");
    } catch (e) {
      fail(e);
    }
  };
  if (!list) return <Wait text="Opening" />;
  return (
    <>
      <p className="vtop">
        <button className="pill line" onClick={() => window.dispatchEvent(new Event("stet-save-version"))}>
          Save a version now
        </button>
      </p>
      <ul>
        {list.length === 0 && <li className="muted">A version is kept before every review, and whenever you press ⌘S.</li>}
        {list.map((v) => (
          <li className="ver" key={v.id}>
            <b>
              {when(v.createdAt)}, {clock(v.createdAt)}
            </b>
            <span>
              {v.reason} · {v.words.toLocaleString()} words
            </span>
            <button
              className="txt"
              onClick={() =>
                void api<VersionMeta & { doc: DocNode }>(`/api/pieces/${piece.id}/versions/${v.id}`).then(setView).catch(fail)
              }
            >
              Look
            </button>
          </li>
        ))}
      </ul>
      {view && (
        <Dialog onClose={() => setView(null)} label="Version" id="verDlg">
          <div className="exp-h">
            <div>
              <h1>{view.title || "Untitled"}</h1>
              <p className="muted">
                {when(view.createdAt)}, {clock(view.createdAt)} · {view.reason}
              </p>
            </div>
            <IconButton icon="x" label="Close" onClick={() => setView(null)} />
          </div>
          <div
            className="prose vbody"
            dangerouslySetInnerHTML={{
              __html: toHtml({ title: view.title, dek: "", doc: view.doc }).replace(/<h1>[\s\S]*?<\/h1>/, ""),
            }}
          />
          <div className="exp-f">
            <span>What you have now is kept as a version first.</span>
            <button className="pill primary" onClick={() => void restore(view)}>
              Restore this version
            </button>
          </div>
        </Dialog>
      )}
    </>
  );
}

export function LetterPanel({
  review,
  onJump,
  onAgain,
}: {
  review: Review;
  onJump: (block: number) => void;
  onAgain: () => void;
}) {
  const l = review.letter;
  if (!l) return null;
  return (
    <div className="letter">
      {l.paragraphs.map((p, i) => (
        <p key={i}>{p}</p>
      ))}
      <h3>What to fix first</h3>
      <ol>
        {l.fixes.map((f, i) => (
          <li key={i}>
            <span>
              {f.text}{" "}
              <button className="txt" onClick={() => onJump(f.block)}>
                Show me
              </button>
            </span>
          </li>
        ))}
      </ol>
      <h3>A question</h3>
      <p>{l.question}</p>
      <p className="muted small">
        Written {when(review.createdAt).toLowerCase()}.{" "}
        <button className="txt" onClick={onAgain}>
          Write a new letter
        </button>
      </p>
    </div>
  );
}
