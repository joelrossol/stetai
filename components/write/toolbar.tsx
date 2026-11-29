"use client";

import type { Editor } from "@tiptap/react";
import { useEditorState } from "@tiptap/react";
import { useRef, useState } from "react";
import { safeUrl } from "@/lib/url";
import { Icon } from "../icons";
import { say, useStore } from "../store";
import { Menu } from "../ui";
import { insertEmbed, insertFootnote, insertImages, insertPullQuote } from "./insert";
import { imagesIn } from "./upload";

const STYLES = { p: "Text", h2: "Heading", h3: "Subheading", quote: "Quote" } as const;
type Style = keyof typeof STYLES;

export function setStyle(editor: Editor, s: Style): void {
  const c = editor.chain().focus();
  if (s === "p") c.clearNodes().run();
  else if (s === "quote") c.clearNodes().setBlockquote().run();
  else
    c.clearNodes()
      .setHeading({ level: s === "h2" ? 2 : 3 })
      .run();
}

export function LinkForm({ editor, onDone }: { editor: Editor; onDone: () => void }) {
  const [v, setV] = useState(String(editor.getAttributes("link").href ?? ""));
  return (
    <form
      className="linkform"
      onSubmit={(e) => {
        e.preventDefault();
        const raw = v.trim();
        const url = raw && safeUrl(/^[a-z]+:/i.test(raw) ? raw : `https://${raw}`);
        if (raw && !url) return say("That isn’t a web address.");
        const c = editor.chain().focus().extendMarkRange("link");
        if (url) c.setLink({ href: url }).run();
        else c.unsetLink().run();
        onDone();
      }}
    >
      <input
        className="ask"
        autoFocus
        value={v}
        onChange={(e) => setV(e.target.value)}
        placeholder="Paste a link"
        aria-label="Link address"
      />
      <button className="txt">{v.trim() ? "Link" : "Remove"}</button>
    </form>
  );
}

function ToolButton({
  label,
  icon,
  run,
  on,
  text,
}: {
  label: string;
  icon: React.ReactNode;
  run: () => void;
  on?: boolean;
  text?: string;
}) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      aria-pressed={on}
      onMouseDown={(e) => e.preventDefault()}
      onClick={run}
    >
      {icon}
      {text && <span>{text}</span>}
    </button>
  );
}

export function Toolbar({ editor, words }: { editor: Editor; words: number }) {
  const file = useRef<HTMLInputElement>(null);
  const saved = useStore((s) => s.boot!.saved);
  const st = useEditorState({
    editor,
    selector: ({ editor: e }) => ({
      style: (e.isActive("heading", { level: 2 })
        ? "h2"
        : e.isActive("heading", { level: 3 })
          ? "h3"
          : e.isActive("blockquote")
            ? "quote"
            : "p") as Style,
      bold: e.isActive("bold"),
      italic: e.isActive("italic"),
      underline: e.isActive("underline"),
      link: e.isActive("link"),
      ul: e.isActive("bulletList"),
      ol: e.isActive("orderedList"),
      canUndo: e.can().undo(),
    }),
  });
  const c = () => editor.chain().focus();
  const embeds = saved.filter((s) => s.kind === "Video" || s.kind === "Post").slice(0, 8);
  return (
    <div className="fbarw">
      <div className="fbar" role="toolbar" aria-label="Formatting">
        <select
          className="sel"
          aria-label="Text style"
          value={st.style}
          onChange={(e) => setStyle(editor, e.target.value as Style)}
        >
          {(Object.keys(STYLES) as Style[]).map((k) => (
            <option key={k} value={k}>
              {STYLES[k]}
            </option>
          ))}
        </select>
        <hr />
        <ToolButton label="Bold" icon={<b>B</b>} run={() => c().toggleBold().run()} on={st.bold} />
        <ToolButton label="Italic" icon={<i>I</i>} run={() => c().toggleItalic().run()} on={st.italic} />
        <ToolButton label="Underline" icon={<u>U</u>} run={() => c().toggleUnderline().run()} on={st.underline} />
        <Menu button={<Icon name="link" />} label="Link" buttonClass={st.link ? "on" : ""} className="blk">
          {(close) => <LinkForm editor={editor} onDone={close} />}
        </Menu>
        <hr />
        <ToolButton label="Bullets" icon={<Icon name="ul" />} run={() => c().toggleBulletList().run()} on={st.ul} />
        <ToolButton label="Numbers" icon={<Icon name="ol" />} run={() => c().toggleOrderedList().run()} on={st.ol} />
        <hr />
        <ToolButton label="Image" icon={<Icon name="img" />} run={() => file.current?.click()} text="Image" />
        <ToolButton label="Pull quote" icon={<Icon name="quote" />} run={() => insertPullQuote(editor)} text="Pull quote" />
        <ToolButton label="Footnote" icon={<Icon name="note" />} run={() => insertFootnote(editor)} text="Footnote" />
        <Menu
          button={
            <>
              <Icon name="embed" />
              <span>Embed</span>
            </>
          }
          label="Embed"
          className="blk"
        >
          {(close) => (
            <>
              <p className="mh">
                {embeds.length ? "Videos and posts you’ve saved" : "Save a video or post first, and it will show up here."}
              </p>
              {embeds.map((s) => (
                <button
                  key={s.id}
                  onClick={() => {
                    insertEmbed(editor, s);
                    close();
                  }}
                >
                  <Icon name={s.kind === "Video" ? "embed" : "quote"} />
                  <b>{s.title}</b>
                </button>
              ))}
            </>
          )}
        </Menu>
        <ToolButton label="Divider" icon={<Icon name="rule" />} run={() => c().setHorizontalRule().run()} />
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
        <span className="sp1" />
        <span className="muted cnt">
          <span className="mono">{words.toLocaleString()}</span> words
        </span>
      </div>
    </div>
  );
}
