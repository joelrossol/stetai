"use client";

import type { Editor } from "@tiptap/react";
import type { Node as PMNode } from "@tiptap/pm/model";
import { useCallback, useEffect, useState, useSyncExternalStore } from "react";
import { Icon } from "../icons";

export interface Heading {
  pos: number;
  level: number;
  text: string;
}

const NONE: Heading[] = [];
const cache = new WeakMap<PMNode, Heading[]>();

/** The headings that are really in the piece, in order. Nothing is inferred. */
export function headingsOf(doc: PMNode): Heading[] {
  const known = cache.get(doc);
  if (known) return known;
  const out: Heading[] = [];
  doc.forEach((node, pos) => {
    if (node.type.name === "heading") out.push({ pos, level: Number(node.attrs.level), text: node.textContent.trim() });
  });
  cache.set(doc, out);
  return out;
}

function useHeadings(editor: Editor | null): Heading[] {
  const subscribe = useCallback(
    (changed: () => void) => {
      editor?.on("transaction", changed);
      return () => void editor?.off("transaction", changed);
    },
    [editor],
  );
  return useSyncExternalStore(
    subscribe,
    () => (editor ? headingsOf(editor.state.doc) : NONE),
    () => NONE,
  );
}

const scroller = () => document.getElementById("wscroll");
const elementAt = (editor: Editor, pos: number) => editor.view.nodeDOM(pos) as HTMLElement | null;

/** The space kept above a heading after jumping to it. */
const MARGIN = 28;

export function Outline({ editor, title, onHide }: { editor: Editor | null; title: string; onHide: () => void }) {
  const headings = useHeadings(editor);
  const [at, setAt] = useState(-1);

  // Follows along while scrolling: the section being read is the last heading above the upper part of the page.
  useEffect(() => {
    const box = scroller();
    if (!box || !editor) return;
    const follow = () => {
      const top = box.getBoundingClientRect().top + Math.min(160, box.clientHeight * 0.3);
      let found = -1;
      headings.forEach((h, i) => {
        const el = elementAt(editor, h.pos);
        if (el && el.getBoundingClientRect().top <= top) found = i;
      });
      // At the very bottom, short last sections can never reach the top.
      if (headings.length && box.scrollTop + box.clientHeight >= box.scrollHeight - 4) {
        const last = elementAt(editor, headings[headings.length - 1].pos);
        if (last && last.getBoundingClientRect().top < box.getBoundingClientRect().bottom)
          found = Math.max(found, headings.length - 1);
      }
      setAt(found);
    };
    follow();
    box.addEventListener("scroll", follow, { passive: true });
    window.addEventListener("resize", follow);
    return () => {
      box.removeEventListener("scroll", follow);
      window.removeEventListener("resize", follow);
    };
  }, [editor, headings]);

  const jump = (i: number) => {
    const box = scroller();
    if (!box || !editor) return;
    if (i < 0) {
      box.scrollTo({ top: 0, behavior: "smooth" });
      document.querySelector<HTMLTextAreaElement>(".ttl")?.focus({ preventScroll: true });
      return;
    }
    const el = elementAt(editor, headings[i].pos);
    if (!el) return;
    box.scrollTo({
      top: box.scrollTop + el.getBoundingClientRect().top - box.getBoundingClientRect().top - MARGIN,
      behavior: "smooth",
    });
    // The cursor lands at the end of the heading, ready to carry on in that section.
    editor.commands.setTextSelection(headings[i].pos + editor.state.doc.nodeAt(headings[i].pos)!.nodeSize - 1);
    editor.view.focus();
  };

  return (
    <>
      <div className="ol-h">
        <span>Outline</span>
        <button className="ic" aria-label="Hide the outline" title="Hide the outline" onClick={onHide}>
          <Icon name="x" />
        </button>
      </div>
      <div className="sub-s">
        <button className="ol-t" aria-current={at === -1} onClick={() => jump(-1)}>
          {title || "Untitled"}
        </button>
        {headings.length === 0 ? (
          <p className="ol-none">Headings you add will show up here. Choose Heading in the toolbar, or type ## and a space.</p>
        ) : (
          <ol className="ol">
            {headings.map((h, i) => (
              <li key={`${h.pos}-${h.text}`}>
                <button className={`ol-i l${h.level}`} aria-current={at === i} onClick={() => jump(i)}>
                  {h.text || <i>Empty heading</i>}
                </button>
              </li>
            ))}
          </ol>
        )}
      </div>
    </>
  );
}
