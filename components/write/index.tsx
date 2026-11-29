"use client";

import { EditorContent, useEditor, type Editor } from "@tiptap/react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { DESKS, EMPHASIS, PIECE_TYPES, STANDARDS, STATUSES, type Desk, type PieceType, type Status } from "@/lib/catalog";
import { liveBlocks } from "@/lib/doc/apply";
import { toHtml } from "@/lib/doc/export";
import { follow } from "@/lib/doc/follow";
import type { DocNode } from "@/lib/doc/model";
import type { Piece } from "@/lib/types";
import { api } from "../api";
import { ExportDialog } from "../dialogs";
import { extensions } from "../editor/extensions";
import { DrawerButton, Frame } from "../frame";
import { Icon } from "../icons";
import { downloadEverything } from "../platform";
import { go } from "../router";
import { fail, say, useStore, type SaveState } from "../store";
import { IconButton, Menu, Wait, when } from "../ui";
import { FloatingTools } from "./floating";
import { PieceHead } from "./head";
import { insertImages } from "./insert";
import { Outline } from "./outline";
import { LetterPanel, LibraryPanel, VersionsPanel } from "./panels";
import { Toolbar } from "./toolbar";
import { imagesIn } from "./upload";

const SAVE_TEXT: Record<SaveState, string> = {
  saved: "Saved",
  dirty: "Saving",
  saving: "Saving",
  error: "Not saved yet",
  conflict: "Changed elsewhere",
};
type Panel = "library" | "versions" | "letter" | null;

function remembered(key: string, fallback: boolean): boolean {
  try {
    return (localStorage.getItem(key) ?? String(fallback)) === "true";
  } catch {
    return fallback;
  }
}
const remember = (key: string, v: boolean) => {
  try {
    localStorage.setItem(key, String(v));
  } catch {
    // It just won't be remembered.
  }
};

export function Write({ id }: { id: string }) {
  const piece = useStore((s) => s.full[id]);
  const epoch = useStore((s) => s.epoch[id] ?? 0);
  const [missing, setMissing] = useState<string | null>(null);
  const [ready, setReady] = useState(false);
  useEffect(() => {
    const { open, loadReviews } = useStore.getState();
    open(id)
      .then(() => {
        setReady(true);
        return loadReviews(id);
      })
      .catch((e) => setMissing(e instanceof Error ? e.message : "Couldn’t open that."));
    // Leaving the page sends anything that hasn't been saved.
    return () => void useStore.getState().flush(id);
  }, [id]);
  if (missing)
    return (
      <Frame>
        <div className="none">
          <b>{missing}</b>
          <button className="pill line" onClick={() => go("/pieces")}>
            All pieces
          </button>
        </div>
      </Frame>
    );
  if (!piece || !ready)
    return (
      <Frame>
        <div className="page">
          <Wait text="Opening" />
        </div>
      </Frame>
    );
  return <Editing key={epoch} piece={piece} />;
}

function Editing({ piece }: { piece: Piece }) {
  const id = piece.id;
  const saving = useStore((s) => s.saving[id] ?? "saved");
  const letter = useStore((s) => s.reviews[id]?.reviews.find((r) => r.kind === "letter"));
  const letterJob = useStore((s) => s.boot!.jobs.find((j) => j.pieceId === id && j.kind === "letter"));
  const { edit, flush, resolve, setTrash, ask } = useStore.getState();
  const [outline, setOutline] = useState(() => remembered("stet-outline", true));
  const [panel, setPanel] = useState<Panel>(null);
  const [claim, setClaim] = useState<string | null>(null);
  const [preview, setPreview] = useState(false);
  const [focus, setFocus] = useState(false);
  const [exporting, setExporting] = useState(false);

  // The document is read once. After that the editor is the source of truth and the store follows it.
  const [initial] = useState<DocNode>(piece.doc);
  const ext = useMemo(() => extensions("Start writing, or type / to add an image, quote or heading"), []);
  const live = useRef<Editor | null>(null);
  const editor = useEditor(
    {
      extensions: ext,
      content: initial,
      immediatelyRender: false,
      onCreate: ({ editor: e }) => {
        live.current = e;
      },
      onUpdate: ({ editor: e }) => edit(id, { doc: e.getJSON() as DocNode }),
      editorProps: {
        attributes: { class: "prose", role: "textbox", "aria-multiline": "true", "aria-label": "Piece text", spellcheck: "true" },
        handlePaste: (_v, e) => {
          const files = imagesIn(e.clipboardData?.files);
          // Word processors put a picture of the text on the clipboard too, so words win.
          if (!files.length || e.clipboardData?.getData("text/plain")) return false;
          void insertImages(live.current!, files);
          return true;
        },
        handleDrop: (view, e, _s, moved) => {
          const files = imagesIn(e.dataTransfer?.files);
          if (moved || !files.length) return false;
          const at = view.posAtCoords({ left: e.clientX, top: e.clientY });
          if (at) live.current!.commands.setTextSelection(at.pos);
          void insertImages(live.current!, files);
          return true;
        },
      },
    },
    [id],
  );

  const showPanel = useCallback((p: Panel) => setPanel((cur) => (cur === p ? null : p)), []);
  const toggleOutline = (v: boolean) => {
    setOutline(v);
    remember("stet-outline", v);
  };

  const saveVersion = useCallback(async () => {
    try {
      await flush(id);
      await api(`/api/pieces/${id}/versions`, { method: "POST" });
      window.dispatchEvent(new Event("stet-version"));
      say("Version saved");
    } catch (e) {
      fail(e);
    }
  }, [flush, id]);

  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "s") {
        e.preventDefault();
        void saveVersion();
      }
      if (e.key === "Escape") setFocus(false);
    };
    const leave = () => void flush(id);
    const onVersion = () => void saveVersion();
    document.addEventListener("keydown", key);
    window.addEventListener("pagehide", leave);
    window.addEventListener("stet-save-version", onVersion);
    return () => {
      document.removeEventListener("keydown", key);
      window.removeEventListener("pagehide", leave);
      window.removeEventListener("stet-save-version", onVersion);
    };
  }, [flush, id, saveVersion]);

  // In focus mode the block being written stays dark and the rest fades.
  useEffect(() => {
    if (!editor || !focus) return;
    const mark = () => {
      const dom = editor.view.dom;
      dom.querySelectorAll(".here").forEach((x) => x.classList.remove("here"));
      const { $from } = editor.state.selection;
      const el = $from.depth ? editor.view.nodeDOM($from.before(1)) : null;
      (el as HTMLElement | null)?.classList?.add("here");
    };
    mark();
    editor.on("selectionUpdate", mark);
    return () => {
      editor.off("selectionUpdate", mark);
      editor.view.dom.querySelectorAll(".here").forEach((x) => x.classList.remove("here"));
    };
  }, [editor, focus]);

  /** The letter points at paragraphs by number, as they were when it was written. */
  const jumpToBlock = (n: number) => {
    if (!editor) return;
    const blocks = liveBlocks(editor.state.doc);
    const b = blocks[letter?.blocks.length ? (follow(letter.blocks, blocks)[n] ?? -1) : n];
    if (!b) return say("That paragraph isn’t there any more.");
    const el = editor.view.nodeDOM(b.start - 1) as HTMLElement | null;
    el?.scrollIntoView({ block: "center", behavior: "smooth" });
    el?.animate?.([{ backgroundColor: "var(--active)" }, { backgroundColor: "transparent" }], { duration: 1600 });
  };

  const tabs: [Exclude<Panel, null>, string][] = [
    ["library", "Library"],
    ["versions", "Versions"],
    ...(letter || letterJob ? ([["letter", "Letter"]] as [Exclude<Panel, null>, string][]) : []),
  ];

  return (
    <Frame
      focus={focus}
      subLabel="Outline"
      sub={
        outline && !focus && !preview ? (
          <Outline editor={editor} title={piece.title} onHide={() => toggleOutline(false)} />
        ) : undefined
      }
      panelLabel="Tools"
      panel={
        panel && !focus && !preview && editor ? (
          <>
            <div className="ptabs" role="tablist">
              {tabs.map(([k, name]) => (
                <button key={k} role="tab" aria-selected={panel === k} onClick={() => setPanel(k)}>
                  {name}
                </button>
              ))}
              <IconButton icon="x" label="Close panel" onClick={() => setPanel(null)} />
            </div>
            <div className="pbody">
              {panel === "library" && (
                <LibraryPanel editor={editor} pieceId={id} claim={claim} onClearClaim={() => setClaim(null)} />
              )}
              {panel === "versions" && <VersionsPanel piece={piece} />}
              {panel === "letter" &&
                (letterJob ? (
                  <Wait text="Claude is writing your letter" />
                ) : letter ? (
                  <LetterPanel review={letter} onJump={jumpToBlock} onAgain={() => void ask({ kind: "letter", pieceId: id })} />
                ) : null)}
            </div>
          </>
        ) : undefined
      }
    >
      <div className="bar">
        {outline ? (
          <DrawerButton label="Outline" />
        ) : (
          <IconButton icon="outline" label="Show the outline" onClick={() => toggleOutline(true)} />
        )}
        <div className="crumb">
          <button onClick={() => go("/pieces")}>Pieces</button>/<span className="cur">{piece.title || "Untitled"}</span>
        </div>
        <span className="sp1" />
        <Menu
          buttonClass={`savep ${saving}`}
          className="save right"
          label={SAVE_TEXT[saving]}
          button={
            <>
              <i />
              <span className="hide-s">{SAVE_TEXT[saving]}</span>
            </>
          }
        >
          {(close) => (
            <>
              <p>
                <b>Stet saves as you type.</b>{" "}
                {saving === "error"
                  ? "It can’t reach the server right now. Your changes are kept in this browser and will be sent when it can."
                  : "A version is kept before every review, and whenever you press ⌘S."}
              </p>
              <button
                onClick={() => {
                  setPanel("versions");
                  close();
                }}
              >
                <b>See versions</b>
              </button>
              <button
                onClick={() => {
                  void saveVersion();
                  close();
                }}
              >
                <b>Save a version now</b>
                <span className="mono">⌘S</span>
              </button>
              <button
                onClick={() => {
                  close();
                  void downloadEverything();
                }}
              >
                <b>Download everything</b>
              </button>
              <button
                onClick={() => {
                  void setTrash(id, true);
                  go("/pieces");
                }}
              >
                <b>Move to Trash</b>
              </button>
            </>
          )}
        </Menu>
        <button className="pill line sm" aria-pressed={preview} onClick={() => setPreview(!preview)}>
          <Icon name="eye" />
          <span className="hide-s">{preview ? "Back to editing" : "Preview"}</span>
        </button>
        <IconButton icon="focus" label="Focus mode" pressed={focus} onClick={() => setFocus(!focus)} />
        <IconButton icon="save" label="Your saved library" pressed={panel === "library"} onClick={() => showPanel("library")} />
        <IconButton icon="out" label="Export" className="hide-s" onClick={() => setExporting(true)} />
        <ReviewMenu
          piece={piece}
          onLetter={() => void ask({ kind: "letter", pieceId: id }).then((j) => j && setPanel("letter"))}
          hasLetter={Boolean(letter)}
          onOpenLetter={() => setPanel("letter")}
        />
      </div>
      {saving === "conflict" && (
        <div className="banner" role="alert">
          <span>This piece was changed in another window or on another device.</span>
          <button className="pill line sm" onClick={() => void resolve(id, "mine")}>
            Keep this one
          </button>
          <button className="pill line sm" onClick={() => void resolve(id, "theirs")}>
            Use the other
          </button>
        </div>
      )}
      {editor && !preview && <Toolbar editor={editor} words={piece.words} />}
      <div className="scroll" id="wscroll">
        {preview ? (
          <div className={`pv pv-${piece.type}`}>
            <div className="pvp">
              <PieceHead piece={piece} readOnly />
              <div className="prose" dangerouslySetInnerHTML={{ __html: previewHtml(piece) }} />
            </div>
          </div>
        ) : (
          <article className={`page pt-${piece.type}`}>
            <PieceHead piece={piece} onEnter={() => editor?.commands.focus("start")} />
            <Meta piece={piece} />
            <EditorContent editor={editor} />
            {editor && (
              <FloatingTools
                editor={editor}
                onFindSource={(t) => {
                  setClaim(t);
                  setPanel("library");
                }}
              />
            )}
          </article>
        )}
      </div>
      {exporting && <ExportDialog piece={piece} onClose={() => setExporting(false)} />}
    </Frame>
  );
}

/** The export writes real HTML, so the preview shows exactly what readers would get. */
function previewHtml(piece: Piece): string {
  return toHtml(piece)
    .replace(/^<article>\n/, "")
    .replace(/\n<\/article>\n$/, "")
    .replace(/<h1>[\s\S]*?<\/h1>\n/, "")
    .replace(/<p class="dek">[\s\S]*?<\/p>\n/, "");
}

function Meta({ piece }: { piece: Piece }) {
  const boot = useStore((s) => s.boot)!;
  const { edit, label } = useStore.getState();
  const id = piece.id;
  const [naming, setNaming] = useState(false);
  return (
    <div className="meta">
      <select
        className="sel"
        aria-label="Type"
        value={piece.type}
        onChange={(e) => edit(id, { type: e.target.value as PieceType })}
      >
        {(Object.keys(PIECE_TYPES) as PieceType[]).map((k) => (
          <option key={k} value={k}>
            {PIECE_TYPES[k].name}
          </option>
        ))}
      </select>
      <select
        className="sel"
        aria-label="Progress"
        value={piece.status}
        onChange={(e) => edit(id, { status: e.target.value as Status })}
      >
        {STATUSES.map((s) => (
          <option key={s}>{s}</option>
        ))}
      </select>
      <select
        className="sel"
        aria-label="Folder"
        value={piece.folderId ?? ""}
        onChange={(e) => edit(id, { folderId: e.target.value || null })}
      >
        <option value="">Unfiled</option>
        {boot.folders.map((f) => (
          <option key={f.id} value={f.id}>
            {f.parentId ? `${boot.folders.find((x) => x.id === f.parentId)?.name} / ` : ""}
            {f.name}
          </option>
        ))}
      </select>
      <label className="duef">
        Due{" "}
        <input type="date" value={piece.due ?? ""} aria-label="Due" onChange={(e) => edit(id, { due: e.target.value || null })} />
      </label>
      {piece.labels.map((l) => (
        <button
          key={l}
          className="tag"
          title="Remove this label"
          onClick={() => edit(id, { labels: piece.labels.filter((x) => x !== l) })}
        >
          {l}
        </button>
      ))}
      {naming ? (
        <input
          className="taginput"
          autoFocus
          placeholder="New label"
          aria-label="New label"
          onBlur={() => setNaming(false)}
          onKeyDown={async (e) => {
            if (e.key === "Escape") setNaming(false);
            const v = e.currentTarget.value.trim();
            if (e.key !== "Enter" || !v) return;
            const l = await label(v);
            if (l && !piece.labels.includes(l.name)) edit(id, { labels: [...piece.labels, l.name] });
            setNaming(false);
          }}
        />
      ) : (
        <select
          className="sel"
          aria-label="Add a label"
          value=""
          onChange={(e) => {
            if (e.target.value === "+new") setNaming(true);
            else if (e.target.value) edit(id, { labels: [...piece.labels, e.target.value] });
          }}
        >
          <option value="">Add label</option>
          {boot.labels
            .filter((l) => !piece.labels.includes(l.name))
            .map((l) => (
              <option key={l.id}>{l.name}</option>
            ))}
          <option value="+new">New label…</option>
        </select>
      )}
    </div>
  );
}

function ReviewMenu({
  piece,
  onLetter,
  hasLetter,
  onOpenLetter,
}: {
  piece: Piece;
  onLetter: () => void;
  hasLetter: boolean;
  onOpenLetter: () => void;
}) {
  const reviews = useStore((s) => s.reviews[piece.id]?.reviews);
  const settings = useStore((s) => s.boot!.settings);
  const { patchBoot } = useStore.getState();
  const open = (d: string) => go(`/pieces/${piece.id}/review/${d}`);
  const last = (k: string) => reviews?.find((r) => r.kind === k);
  return (
    <Menu
      buttonClass="pill primary"
      className="rev right"
      button={
        <>
          Review
          <Icon name="down" />
        </>
      }
    >
      {(close) => (
        <>
          <button className="full" onClick={() => open("report")}>
            <Icon name="report" />
            <span>
              <b>Full editorial report</b>
              <small>
                All 18 checks a senior editor would make
                {last("report") && ` · last run ${when(last("report")!.createdAt).toLowerCase()}`}
              </small>
            </span>
          </button>
          <div className="rgrid2">
            {(Object.keys(DESKS) as Desk[]).map((k) => (
              <button key={k} onClick={() => open(k)}>
                <Icon name={k} />
                <span>
                  <b>
                    {DESKS[k].name}
                    {EMPHASIS[piece.type].includes(k) && <em>key for {PIECE_TYPES[piece.type].name.toLowerCase()}</em>}
                  </b>
                  <small>{DESKS[k].q}</small>
                </span>
              </button>
            ))}
            <button
              onClick={() => {
                close();
                if (hasLetter) onOpenLetter();
                else onLetter();
              }}
            >
              <Icon name="mail" />
              <span>
                <b>Editor’s letter</b>
                <small>One page, no changes to your text</small>
              </span>
            </button>
          </div>
          <label className="std">
            Hold it to the standard of{" "}
            <select
              className="sel"
              value={settings.standard}
              onChange={(e) => {
                patchBoot({ settings: { ...settings, standard: e.target.value } });
                void api("/api/settings", { method: "PATCH", body: { standard: e.target.value } }).catch(fail);
              }}
            >
              {STANDARDS.map((s) => (
                <option key={s}>{s}</option>
              ))}
            </select>
          </label>
        </>
      )}
    </Menu>
  );
}
