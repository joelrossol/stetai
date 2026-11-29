"use client";

import type { Editor } from "@tiptap/react";
import { useEditorState } from "@tiptap/react";
import { NodeSelection } from "@tiptap/pm/state";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { Icon } from "../icons";
import { insertFootnote, insertImages, insertPullQuote } from "./insert";
import { LinkForm, setStyle } from "./toolbar";
import { imagesIn } from "./upload";

/** Keeps a floating box beside the text and inside the window, and moves it when the page scrolls. */
function Floating({
  at,
  className,
  children,
  below,
}: {
  at: () => DOMRect | null;
  className: string;
  children: React.ReactNode;
  below?: boolean;
}) {
  const ref = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const place = () => {
      const el = ref.current;
      const r = at();
      if (!el) return;
      if (!r) {
        el.style.visibility = "hidden";
        return;
      }
      const top = below ? r.bottom + 6 : r.top - el.offsetHeight - 9;
      el.style.left = `${Math.max(10, Math.min(window.innerWidth - el.offsetWidth - 10, below ? r.left : r.left + r.width / 2 - el.offsetWidth / 2))}px`;
      el.style.top = `${Math.max(60, Math.min(window.innerHeight - el.offsetHeight - 10, top))}px`;
      el.style.visibility = "visible";
    };
    place();
    const box = document.getElementById("wscroll");
    box?.addEventListener("scroll", place, { passive: true });
    window.addEventListener("resize", place);
    return () => {
      box?.removeEventListener("scroll", place);
      window.removeEventListener("resize", place);
    };
  });
  return (
    <div
      ref={ref}
      className={className}
      style={{ visibility: "hidden" }}
      onMouseDown={(e) => !(e.target as HTMLElement).closest("input, textarea") && e.preventDefault()}
    >
      {children}
    </div>
  );
}

type Mode =
  | { kind: "none" }
  | { kind: "text"; from: number; to: number }
  | { kind: "slash"; pos: number }
  | { kind: "blank"; pos: number }
  | { kind: "node"; pos: number; name: string };

function modeOf(editor: Editor): Mode {
  const sel = editor.state.selection;
  if (sel instanceof NodeSelection && ["footnote", "figure", "embed"].includes(sel.node.type.name))
    return { kind: "node", pos: sel.from, name: sel.node.type.name };
  const { $from, empty, from, to } = sel;
  for (let d = $from.depth; d > 0; d--)
    if (["figure", "pullQuote", "sourceQuote"].includes($from.node(d).type.name) && empty)
      return { kind: "node", pos: $from.before(d), name: $from.node(d).type.name };
  if (!empty) return editor.state.doc.textBetween(from, to, " ").trim() ? { kind: "text", from, to } : { kind: "none" };
  if ($from.depth === 1 && $from.parent.type.name === "paragraph") {
    if ($from.parent.textContent === "/") return { kind: "slash", pos: $from.before(1) };
    if (!$from.parent.content.size) return { kind: "blank", pos: $from.before(1) };
  }
  return { kind: "none" };
}

type Item = [icon: string, name: string, run: () => void];

function BlockMenu({ rect, items, run }: { rect: () => DOMRect | null; items: Item[]; run: (fn: () => void) => void }) {
  return (
    <Floating className="menu blk open" below at={rect}>
      {items.map(([icon, name, fn]) => (
        <button key={name} type="button" onClick={() => run(fn)}>
          <Icon name={icon} />
          <b>{name}</b>
        </button>
      ))}
    </Floating>
  );
}

export function FloatingTools({ editor, onFindSource }: { editor: Editor; onFindSource: (text: string) => void }) {
  const mode = useEditorState({
    editor,
    selector: ({ editor: e }) => modeOf(e),
    equalityFn: (a, b) => JSON.stringify(a) === JSON.stringify(b),
  });
  const focused = useEditorState({ editor, selector: ({ editor: e }) => e.isFocused });
  const file = useRef<HTMLInputElement>(null);
  const [ui, setUi] = useState<{ key: string; show: "menu" | "link" } | null>(null);
  const [dragging, setDragging] = useState(false);
  const modeKey = JSON.stringify(mode);

  // What's open belongs to where the cursor was. Moving on closes it.
  const menu = ui?.key === modeKey && ui.show === "menu";
  const linking = ui?.key === modeKey && ui.show === "link";
  // The bar waits until the mouse is let go, so it doesn't chase a selection being made.
  useEffect(() => {
    const down = (e: MouseEvent) => (e.target as HTMLElement).closest(".ProseMirror") && setDragging(true);
    const up = () => setDragging(false);
    document.addEventListener("mousedown", down);
    document.addEventListener("mouseup", up);
    return () => {
      document.removeEventListener("mousedown", down);
      document.removeEventListener("mouseup", up);
    };
  }, []);

  const rectOf = (from: number, to: number): DOMRect | null => {
    try {
      const a = editor.view.coordsAtPos(from);
      const b = editor.view.coordsAtPos(to, -1);
      const left = Math.min(a.left, b.left);
      const oneLine = Math.abs(a.top - b.top) < 4;
      return new DOMRect(left, a.top, oneLine ? Math.max(b.left - a.left, 1) : 320, b.bottom - a.top);
    } catch {
      return null;
    }
  };
  const nodeRect = (pos: number) => (editor.view.nodeDOM(pos) as HTMLElement | null)?.getBoundingClientRect?.() ?? null;

  const items: Item[] = [
    ["img", "Image", () => file.current?.click()],
    ["quote", "Pull quote", () => insertPullQuote(editor)],
    ["heading", "Heading", () => setStyle(editor, "h2")],
    ["heading", "Subheading", () => setStyle(editor, "h3")],
    ["quote", "Quote", () => setStyle(editor, "quote")],
    ["ul", "List", () => editor.chain().focus().toggleBulletList().run()],
    ["note", "Footnote", () => insertFootnote(editor)],
    ["rule", "Divider", () => editor.chain().focus().setHorizontalRule().run()],
  ];
  const run = (fn: () => void) => {
    // The "/" that opened the menu shouldn't stay in the text.
    if (mode.kind === "slash")
      editor
        .chain()
        .focus()
        .deleteRange({ from: mode.pos + 1, to: mode.pos + 2 })
        .run();
    setUi(null);
    fn();
  };
  return (
    <>
      <input
        ref={file}
        type="file"
        accept="image/*"
        multiple
        hidden
        onChange={(e) => {
          void insertImages(editor, imagesIn(e.target.files));
          e.target.value = "";
        }}
      />
      {mode.kind === "text" && (focused || linking) && !dragging && (
        <Floating className="float on" at={() => rectOf(mode.from, mode.to)}>
          {linking ? (
            <LinkForm editor={editor} onDone={() => setUi(null)} />
          ) : (
            <>
              <button type="button" aria-label="Bold" onClick={() => editor.chain().focus().toggleBold().run()}>
                <b>B</b>
              </button>
              <button type="button" aria-label="Italic" onClick={() => editor.chain().focus().toggleItalic().run()}>
                <i>I</i>
              </button>
              <button type="button" onClick={() => setUi({ key: modeKey, show: "link" })}>
                Link
              </button>
              <hr />
              <button type="button" onClick={() => insertPullQuote(editor)}>
                Pull quote
              </button>
              <button type="button" onClick={() => onFindSource(editor.state.doc.textBetween(mode.from, mode.to, " ").trim())}>
                Find source
              </button>
              <button
                type="button"
                aria-pressed={editor.isActive("locked")}
                onClick={() => editor.chain().focus().toggleMark("locked").run()}
              >
                {editor.isActive("locked") ? "Unlock" : "Lock"}
              </button>
            </>
          )}
        </Floating>
      )}
      {mode.kind === "blank" && focused && !menu && (
        <Floating
          className="plus-at"
          at={() => {
            const r = nodeRect(mode.pos);
            return r && new DOMRect(r.left - 44, r.top - 2, 30, -9 + r.height);
          }}
          below
        >
          <button
            type="button"
            className="plus"
            aria-label="Add something here"
            onClick={() => setUi({ key: modeKey, show: "menu" })}
          >
            <Icon name="plus" />
          </button>
        </Floating>
      )}
      {mode.kind === "blank" && menu && <BlockMenu rect={() => nodeRect(mode.pos)} items={items} run={run} />}
      {mode.kind === "slash" && focused && <BlockMenu rect={() => nodeRect(mode.pos)} items={items} run={run} />}
      {mode.kind === "node" && mode.name !== "sourceQuote" && (
        <NodeBar key={mode.pos} editor={editor} pos={mode.pos} name={mode.name} rect={() => nodeRect(mode.pos)} />
      )}
    </>
  );
}

function NodeBar({ editor, pos, name, rect }: { editor: Editor; pos: number; name: string; rect: () => DOMRect | null }) {
  const node = editor.state.doc.nodeAt(pos);
  const [alt, setAlt] = useState<string | null>(null);
  const [note, setNote] = useState(String(node?.attrs.text ?? ""));
  if (!node) return null;
  const set = (attrs: Record<string, unknown>) =>
    editor.commands.command(({ tr }) => {
      tr.setNodeMarkup(pos, undefined, { ...node.attrs, ...attrs });
      return true;
    });
  const remove = () =>
    editor
      .chain()
      .focus()
      .deleteRange({ from: pos, to: pos + node.nodeSize })
      .run();
  if (name === "footnote")
    return (
      <Floating className="menu blk open fnbox" below at={rect}>
        <textarea
          autoFocus
          rows={3}
          value={note}
          placeholder="Write the footnote"
          aria-label="Footnote"
          onChange={(e) => setNote(e.target.value)}
          onBlur={() => note !== node.attrs.text && set({ text: note })}
          onKeyDown={(e) => {
            if (e.key === "Escape" || (e.key === "Enter" && !e.shiftKey)) {
              e.preventDefault();
              set({ text: note });
              editor
                .chain()
                .focus(pos + 1)
                .run();
            }
          }}
        />
        <button type="button" className="quiet" onClick={remove}>
          Remove
        </button>
      </Floating>
    );
  const options: [string, string][] =
    name === "figure"
      ? [
          ["", "Column"],
          ["wide", "Wide"],
          ["left", "Left"],
          ["right", "Right"],
        ]
      : name === "pullQuote"
        ? [
            ["", "Center"],
            ["left", "Left"],
            ["right", "Right"],
          ]
        : [];
  const key = name === "figure" ? "size" : "align";
  return (
    <Floating className="float on" at={rect}>
      {alt !== null ? (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            set({ alt });
            setAlt(null);
          }}
        >
          <input
            autoFocus
            value={alt}
            onChange={(e) => setAlt(e.target.value)}
            placeholder="Describe the picture"
            aria-label="Alt text"
          />
          <button>Save</button>
        </form>
      ) : (
        <>
          {options.map(([v, text]) => (
            <button key={v} type="button" aria-pressed={(node.attrs[key] ?? "") === v} onClick={() => set({ [key]: v })}>
              {text}
            </button>
          ))}
          {options.length > 0 && <hr />}
          {name === "figure" && (
            <button type="button" onClick={() => setAlt(String(node.attrs.alt ?? ""))}>
              Alt text
            </button>
          )}
          <button type="button" onClick={remove}>
            Remove
          </button>
        </>
      )}
    </Floating>
  );
}
