"use client";

import { useEffect, useState } from "react";
import { SAVED_KINDS } from "@/lib/catalog";
import type { Piece, Saved, SavedMeta } from "@/lib/types";
import { deepLink, hostOf } from "@/lib/url";
import { api } from "./api";
import { DrawerButton, Frame } from "./frame";
import { Art, Icon } from "./icons";
import { READS_LATER, readsPages } from "./platform";
import { go } from "./router";
import { fail, say, useStore } from "./store";
import { IconButton, Seg, Wait, when } from "./ui";

/** A saved picture can disappear from its site, so there's always a drawn one to fall back on. */
export function Picture({ item }: { item: Pick<SavedMeta, "id" | "image"> }) {
  const [bad, setBad] = useState(false);
  return item.image && !bad ? (
    <img src={item.image} alt="" loading="lazy" referrerPolicy="no-referrer" onError={() => setBad(true)} />
  ) : (
    <Art seed={item.id} />
  );
}

export function SavedCard({ item }: { item: SavedMeta }) {
  const meta = (
    <span className="sm">
      {item.source || hostOf(item.url)} · {when(item.createdAt)}
      {item.usedIn.length > 0 && " · Used"}
    </span>
  );
  if (item.kind === "Post")
    return (
      <button className="sc post" onClick={() => go(`/saved/${item.id}`)}>
        <span className="pq">{item.title}</span>
        {meta}
      </button>
    );
  return (
    <button className="sc" onClick={() => go(`/saved/${item.id}`)}>
      <span className="pic">
        <Picture item={item} />
        {item.kind === "Video" && (
          <span className="len">
            <Icon name="embed" />
            {item.length || "Video"}
          </span>
        )}
      </span>
      <span className="st">{item.title}</span>
      {meta}
    </button>
  );
}

interface SavedFilter {
  kind?: string;
  use?: "new" | "used";
  label?: string;
}

function AddLink() {
  const takeSaved = useStore((s) => s.takeSaved);
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  if (!open)
    return (
      <button className="pill lime wide" onClick={() => setOpen(true)}>
        <Icon name="plus" />
        Add a link
      </button>
    );
  return (
    <form
      className="addlink"
      onSubmit={async (e) => {
        e.preventDefault();
        const form = new FormData(e.currentTarget);
        const url = form.get("url") as string;
        const title = (form.get("title") as string | null)?.trim();
        const passage = (form.get("passage") as string | null)?.trim();
        if (!url.trim()) return;
        setBusy(true);
        try {
          const { saved, existed } = await api<{ saved: Saved; existed: boolean }>("/api/saved", {
            body: { fetch: url, ...(title ? { title } : {}), ...(passage ? { highlights: [{ text: passage }] } : {}) },
          });
          takeSaved(saved);
          go(`/saved/${saved.id}`);
          say(existed ? "Already saved. Moved to the top." : "Saved");
          setOpen(false);
        } catch (err) {
          fail(err);
        }
        setBusy(false);
      }}
    >
      <input
        name="url"
        className="rail-input"
        autoFocus
        placeholder="Paste a link"
        aria-label="Link"
        disabled={busy}
        onKeyDown={(e) => e.key === "Escape" && setOpen(false)}
      />
      {!readsPages() && (
        <>
          <input name="title" className="rail-input" placeholder="Title (optional)" aria-label="Title" disabled={busy} />
          <textarea
            name="passage"
            className="rail-input"
            rows={3}
            placeholder="A passage to keep (optional)"
            aria-label="A passage to keep"
            disabled={busy}
          />
        </>
      )}
      <button className="pill primary sm" disabled={busy}>
        {busy ? "Saving" : "Save"}
      </button>
    </form>
  );
}

export function SavedView({ id }: { id: string | null }) {
  const boot = useStore((s) => s.boot)!;
  const [f, setF] = useState<SavedFilter>({});
  const [layout, setLayout] = useState<"grid" | "list">("grid");
  const rows = boot.saved.filter(
    (s) =>
      (!f.kind || s.kind === f.kind) &&
      (!f.label || s.labels.includes(f.label)) &&
      (!f.use || (f.use === "used") === s.usedIn.length > 0),
  );
  const nav = (name: string, n: number, on: boolean, to: SavedFilter, icon?: string) => (
    <button key={name} className="nav" aria-current={on} onClick={() => setF(to)}>
      {icon && <Icon name={icon} />}
      <span>{name}</span>
      <span className="n">{n}</span>
    </button>
  );
  const labels = boot.labels.filter((l) => boot.saved.some((s) => s.labels.includes(l.name)));

  return (
    <Frame
      subLabel="Saved"
      sub={
        <div className="sub-s">
          <AddLink />
          {nav("Everything", boot.saved.length, !f.kind && !f.use && !f.label, {})}
          <div className="sub-h">Kind</div>
          {SAVED_KINDS.map((k) => nav(`${k}s`, boot.saved.filter((s) => s.kind === k).length, f.kind === k, { kind: k }))}
          <div className="sub-h">Use</div>
          {nav("Not used yet", boot.saved.filter((s) => !s.usedIn.length).length, f.use === "new", { use: "new" })}
          {nav("Used in a piece", boot.saved.filter((s) => s.usedIn.length).length, f.use === "used", { use: "used" })}
          {labels.length > 0 && <div className="sub-h">Labels</div>}
          {labels.map((l) =>
            nav(
              l.name,
              boot.saved.filter((s) => s.labels.includes(l.name)).length,
              f.label === l.name,
              { label: l.name },
              "hash",
            ),
          )}
        </div>
      }
      panel={id ? <SavedPanel key={id} id={id} /> : undefined}
      panelLabel="Saved item"
    >
      <div className="ph">
        <DrawerButton label="Filters" />
        <h1>
          {f.kind
            ? `${f.kind}s`
            : f.label
              ? `#${f.label}`
              : f.use === "new"
                ? "Not used yet"
                : f.use
                  ? "Used in a piece"
                  : "Saved"}
        </h1>
      </div>
      <div className="tools">
        <span className="muted">
          Articles, videos, posts and papers you’ve kept. Stet looks here first for quotes and sources.
        </span>
        <span className="sp1" />
        <Seg
          className="ico"
          label="View"
          value={layout}
          onChange={setLayout}
          options={[
            ["grid", <Icon key="g" name="grid" />, "Grid"],
            ["list", <Icon key="l" name="list" />, "List"],
          ]}
        />
      </div>
      <div className="scroll">
        {rows.length === 0 ? (
          <div className="none">
            <b>Nothing here yet</b>
            Add a link, save something from Research, or use the browser extension.
          </div>
        ) : layout === "grid" ? (
          <div className="gpad">
            <div className="sgrid">
              {rows.map((s) => (
                <SavedCard key={s.id} item={s} />
              ))}
            </div>
          </div>
        ) : (
          <table className="list">
            <thead>
              <tr>
                <th>Title</th>
                <th className="c-typ">Kind</th>
                <th className="c-fol">From</th>
                <th className="c-sta">Used in</th>
                <th className="num">Saved</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((s) => (
                <tr key={s.id} className="pc" onClick={() => go(`/saved/${s.id}`)}>
                  <td className="ti">
                    <button>{s.title}</button>
                  </td>
                  <td className="c-typ">{s.kind}</td>
                  <td className="c-fol">{s.source}</td>
                  <td className="c-sta">{s.usedIn.map((u) => boot.pieces.find((p) => p.id === u)?.title).join(", ")}</td>
                  <td className="num">{when(s.createdAt)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </Frame>
  );
}

/** For when the page behind a link couldn't be read on its own. */
function AddText({ item, onDone, onRead }: { item: Saved; onDone: (body: object) => Promise<void>; onRead: (s: Saved) => void }) {
  const [pasting, setPasting] = useState(false);
  const [busy, setBusy] = useState(false);
  if (pasting)
    return (
      <form
        className="blk"
        onSubmit={(e) => {
          e.preventDefault();
          const text = (new FormData(e.currentTarget).get("text") as string).trim();
          if (text) void onDone({ text });
        }}
      >
        <h3>Text of the page</h3>
        <textarea name="text" className="notebox" rows={8} autoFocus aria-label="Text of the page" />
        <p className="acts">
          <button className="pill primary sm">Keep</button>
        </p>
      </form>
    );
  return (
    <div className="blk">
      <h3>The page itself</h3>
      <p className="muted">Keep its text here so you can search it and pull passages from it.</p>
      <p className="acts">
        {READS_LATER && item.url && (
          <button
            className="pill line sm"
            disabled={busy}
            onClick={async () => {
              setBusy(true);
              try {
                const s = await api<Saved>(`/api/saved/${item.id}/read`, { method: "POST" });
                useStore.getState().takeSaved(s);
                onRead(s);
              } catch (e) {
                fail(e);
              }
              setBusy(false);
            }}
          >
            {busy ? "Reading" : "Read the page"}
          </button>
        )}
        <button className="pill line sm" onClick={() => setPasting(true)}>
          Paste its text
        </button>
      </p>
    </div>
  );
}

function SavedPanel({ id }: { id: string }) {
  const boot = useStore((s) => s.boot)!;
  const { takeSaved, replacePiece, createPiece, patchBoot } = useStore.getState();
  const [s, setS] = useState<Saved | null>(null);
  const [sure, setSure] = useState(false);
  const live = boot.pieces
    .filter((p) => !p.deletedAt && p.status !== "Published")
    .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  const [target, setTarget] = useState(live[0]?.id ?? "");

  useEffect(() => {
    let on = true;
    api<Saved>(`/api/saved/${id}`)
      .then((x) => on && setS(x))
      .catch((e) => {
        fail(e);
        go("/saved", true);
      });
    return () => {
      on = false;
    };
  }, [id]);

  const patch = async (body: object) => {
    try {
      const next = await api<Saved>(`/api/saved/${id}`, { method: "PATCH", body });
      setS(next);
      patchBoot({ saved: boot.saved.map((x) => (x.id === id ? next : x)) });
    } catch (e) {
      fail(e);
    }
  };
  const addTo = async (highlightId: string) => {
    try {
      const p = await api<Piece>(`/api/pieces/${target}/append`, { body: { savedId: id, highlightId } });
      replacePiece(p);
      const next = await api<Saved>(`/api/saved/${id}`);
      setS(next);
      patchBoot({ saved: useStore.getState().boot!.saved.map((x) => (x.id === id ? next : x)) });
      say(`Added to the end of ${p.title || "Untitled"}`, "Open", () => go(`/pieces/${p.id}`));
    } catch (e) {
      fail(e);
    }
  };
  const close = <IconButton icon="x" label="Close" onClick={() => go("/saved")} />;
  if (!s)
    return (
      <>
        <div className="ptabs">
          <span className="sp1" />
          {close}
        </div>
        <div className="pbody">
          <Wait text="Opening" />
        </div>
      </>
    );
  return (
    <>
      <div className="ptabs">
        <span className="eyebrow">{s.kind}</span>
        {close}
      </div>
      <div
        className="pbody"
        onMouseUp={() => {
          // Selecting a passage in the saved text offers to keep it.
          const t = window.getSelection()?.toString().trim() ?? "";
          const inside = window.getSelection()?.anchorNode?.parentElement?.closest(".art-t");
          if (inside && t.length > 15 && !s.highlights.some((h) => h.text === t))
            say("Keep that passage?", "Add highlight", () => void patch({ addHighlight: { text: t.slice(0, 4000) } }));
        }}
      >
        {s.kind !== "Post" && (
          <div className="pic big">
            <Picture item={s} />
          </div>
        )}
        <h2 className="sh">{s.title}</h2>
        <p className="muted">
          {s.source || hostOf(s.url)}
          {s.published && `, ${s.published}`} · saved {when(s.createdAt).toLowerCase()}
        </p>
        {s.url && (
          <p className="open">
            <a className="txt" href={s.url} target="_blank" rel="noopener noreferrer">
              Open the original
            </a>
          </p>
        )}
        <div className="blk">
          <h3>Highlights</h3>
          {s.highlights.length === 0 && (
            <p className="muted">{s.text ? "Select any passage below to keep it." : "Passages you keep show up here."}</p>
          )}
          {s.highlights.length > 0 && live.length > 0 && (
            <label className="muted to">
              Add to{" "}
              <select className="sel" value={target} onChange={(e) => setTarget(e.target.value)}>
                {live.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.title || "Untitled"}
                  </option>
                ))}
              </select>
            </label>
          )}
          {s.highlights.map((h) => (
            <div className="hlq" key={h.id}>
              <blockquote>“{h.text}”</blockquote>
              <div className="acts">
                {target && (
                  <button className="txt" onClick={() => void addTo(h.id)}>
                    Add
                  </button>
                )}
                {s.url && (
                  <a className="txt" href={h.at ? s.url : deepLink(s.url, h.text)} target="_blank" rel="noopener noreferrer">
                    {h.at || "Find in page"}
                  </a>
                )}
                <button className="quiet" onClick={() => void patch({ removeHighlight: h.id })}>
                  Remove
                </button>
              </div>
            </div>
          ))}
        </div>
        <div className="blk">
          <h3>Note</h3>
          <textarea
            key={s.id}
            className="notebox"
            rows={3}
            defaultValue={s.note}
            placeholder="Why you kept it"
            aria-label="Note"
            onBlur={(e) => e.target.value !== s.note && void patch({ note: e.target.value })}
          />
        </div>
        <div className="blk">
          <h3>Labels</h3>
          <p className="tagrow">
            {s.labels.map((l) => (
              <button
                key={l}
                className="tag"
                title="Remove this label"
                onClick={() => void patch({ labels: s.labels.filter((x) => x !== l) })}
              >
                {l}
              </button>
            ))}
            <input
              className="taginput"
              placeholder="Add label"
              aria-label="Add a label"
              list="all-labels"
              onKeyDown={(e) => {
                const v = e.currentTarget.value.trim();
                if (e.key === "Enter" && v) {
                  e.currentTarget.value = "";
                  void patch({ labels: [...s.labels, v] }).then(() => useStore.getState().load());
                }
              }}
            />
            <datalist id="all-labels">
              {boot.labels.map((l) => (
                <option key={l.id} value={l.name} />
              ))}
            </datalist>
          </p>
        </div>
        {s.usedIn.length > 0 && (
          <div className="blk">
            <h3>Used in</h3>
            {s.usedIn.map((u) => (
              <p key={u}>
                <button className="txt" onClick={() => go(`/pieces/${u}`)}>
                  {boot.pieces.find((p) => p.id === u)?.title || "Untitled"}
                </button>
              </p>
            ))}
          </div>
        )}
        {!readsPages() && !s.text && <AddText item={s} onDone={patch} onRead={(n) => setS(n)} />}
        {s.text && (
          <div className="blk art-t">
            {s.text
              .split(/\n{2,}/)
              .slice(0, 400)
              .map((t, i) => (
                <p key={i}>{t}</p>
              ))}
          </div>
        )}
        <div className="blk endacts">
          <button
            className="pill line"
            onClick={async () => {
              try {
                const quote = s.highlights[0];
                const p = await createPiece({
                  type: "blog",
                  title: s.kind === "Post" ? "" : `On “${s.title}”`,
                  labels: s.labels,
                  doc: quote
                    ? {
                        type: "doc",
                        content: [
                          {
                            type: "sourceQuote",
                            attrs: { savedId: s.id, source: s.source, title: s.kind === "Post" ? "" : s.title, url: s.url },
                            content: [{ type: "text", text: quote.text }],
                          },
                          { type: "paragraph" },
                        ],
                      }
                    : undefined,
                });
                await api(`/api/saved/${s.id}/use`, { body: { pieceId: p.id } });
                takeSaved({ ...s, usedIn: [...s.usedIn, p.id] });
                go(`/pieces/${p.id}`);
              } catch (e) {
                fail(e);
              }
            }}
          >
            <Icon name="plus" />
            Start a piece from this
          </button>
          <button
            className={`pill line ${sure ? "danger" : ""}`}
            onBlur={() => setSure(false)}
            onClick={async () => {
              if (!sure) return setSure(true);
              await api(`/api/saved/${s.id}`, { method: "DELETE" }).catch(fail);
              patchBoot({ saved: boot.saved.filter((x) => x.id !== s.id) });
              go("/saved", true);
            }}
          >
            {sure ? "Delete for good" : "Delete"}
          </button>
        </div>
      </div>
    </>
  );
}
