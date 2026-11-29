"use client";

import type { Editor } from "@tiptap/react";
import type { Saved, SavedMeta } from "@/lib/types";
import { fail } from "../store";
import { uploadImage } from "./upload";

/** Everything that can be added to a piece, used by the toolbar and the / menu alike. */

/** The end of the top-level block the cursor is in, so things land after it rather than splitting it. */
function afterBlock(editor: Editor): number {
  const { $to } = editor.state.selection;
  return $to.depth ? $to.after(1) : $to.pos;
}

/** Puts a block after the current one, or in place of it when it's empty. */
export function insertBlock(editor: Editor, node: object): void {
  const { $from, empty } = editor.state.selection;
  const blank = empty && $from.depth === 1 && $from.parent.type.name === "paragraph" && /^\/?$/.test($from.parent.textContent);
  const at = blank ? { from: $from.before(1), to: $from.after(1) } : afterBlock(editor);
  editor.chain().focus().insertContentAt(at, node).scrollIntoView().run();
}

export async function insertImages(editor: Editor, files: File[]): Promise<void> {
  for (const f of files) {
    try {
      insertBlock(editor, { type: "figure", attrs: { src: await uploadImage(f), alt: "" } });
    } catch (e) {
      fail(e);
    }
  }
}

/** Uses the selected words, which stay where they are in the text too. */
export function insertPullQuote(editor: Editor): void {
  const { from, to } = editor.state.selection;
  const text = editor.state.doc.textBetween(from, to, " ").trim();
  insertBlock(editor, { type: "pullQuote", ...(text ? { content: [{ type: "text", text }] } : {}) });
}

export function insertFootnote(editor: Editor): void {
  editor
    .chain()
    .focus()
    .setTextSelection(editor.state.selection.to)
    .insertContent({ type: "footnote", attrs: { text: "" } })
    .run();
  // Leaves the new footnote selected, which opens the box for its words.
  const pos = editor.state.selection.from - 1;
  if (editor.state.doc.nodeAt(pos)?.type.name === "footnote") editor.commands.setNodeSelection(pos);
}

export function insertQuote(editor: Editor, s: Pick<Saved, "id" | "source" | "title" | "url" | "kind">, text: string): void {
  insertBlock(editor, {
    type: "sourceQuote",
    attrs: { savedId: s.id, source: s.source, title: s.kind === "Post" ? "" : s.title, url: s.url },
    content: [{ type: "text", text }],
  });
}

export function insertEmbed(editor: Editor, s: SavedMeta): void {
  insertBlock(editor, { type: "embed", attrs: { savedId: s.id, title: s.title, source: s.source, kind: s.kind, url: s.url } });
}
