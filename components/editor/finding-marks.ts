"use client";

import { Extension } from "@tiptap/core";
import type { Node as PMNode } from "@tiptap/pm/model";
import { Plugin, PluginKey } from "@tiptap/pm/state";
import { Decoration, DecorationSet } from "@tiptap/pm/view";
import { insertBlock, liveBlocks, rangesOf } from "@/lib/doc/apply";
import { placed } from "@/lib/doc/follow";
import type { Finding } from "@/lib/types";

export interface MarksState {
  findings: Finding[];
  /** The review's record of its blocks. */
  then: string[];
  active: string | null;
  /** Suggestion text chosen on the card, by finding. */
  chosen: Record<string, string>;
  quiet: boolean;
  flow: boolean;
}

export const marksKey = new PluginKey<{ state: MarksState; set: DecorationSet }>("findings");

const rateClass = (f: Finding) => ({ Strong: "ok", Solid: "so", "Needs work": "nw", "Must fix": "mf" })[f.rating];
const el = (tag: string, cls: string, text: string, id: string) => {
  const n = document.createElement(tag);
  n.className = cls;
  n.textContent = text;
  n.dataset.f = id;
  return n;
};

/** Draws suggestions over the text without touching it. Nothing here is part of the document. */
export function drawMarks(doc: PMNode, s: MarksState): DecorationSet {
  const blocks = liveBlocks(doc);
  const out: Decoration[] = [];
  for (const f of placed(s.findings, s.then, blocks)) {
    const active = s.active === f.id;
    const decided = f.state !== "open";
    const text = s.chosen[f.id] ?? f.text;
    const on = active ? " active" : "";

    if (f.joinsTo !== null && s.flow) {
      const b = blocks[f.block];
      if (b) {
        const name = decided
          ? {
              accepted: "Bridged",
              edited: "Bridged",
              rejected: "Left as is",
              flagged: "Flagged",
              noted: "Follows",
              muted: "Left as is",
              open: "",
            }[f.state]
          : f.rating === "Strong" || f.rating === "Solid"
            ? "Follows"
            : f.rating === "Needs work"
              ? "Weak link"
              : "Jump";
        out.push(
          Decoration.widget(
            b.end + 1,
            () => {
              const btn = el("button", `join ${rateClass(f)}${decided ? " done" : ""}${on}`, "", f.id) as HTMLButtonElement;
              btn.type = "button";
              const span = document.createElement("span");
              span.textContent = name;
              btn.append(span);
              return btn;
            },
            { side: 1, key: `j-${f.id}-${f.state}-${active}`, ignoreSelection: true },
          ),
        );
      }
    }

    if (f.action === "insert_before" || f.action === "insert_after") {
      const b = insertBlock(blocks, f);
      if (b && active && !decided) {
        const before = f.action === "insert_before";
        out.push(
          Decoration.widget(before ? b.start : b.end, () => el("ins", "ghost", before ? `${text} ` : ` ${text}`, f.id), {
            side: before ? -1 : 1,
            key: `g-${f.id}-${text}`,
            ignoreSelection: true,
          }),
        );
      }
      if (!f.quote && f.joinsTo === null && b && !decided)
        out.push(Decoration.node(b.start - 1, b.end + 1, { class: `fb ${rateClass(f)}${on}`, "data-f": f.id }));
      if (decided && f.finalText) {
        const r = rangesOf(blocks, { block: b?.index ?? f.block, quote: f.finalText, action: "replace" })[0];
        if (r) out.push(Decoration.inline(r.from, r.to, { class: `fd done accepted${on}`, "data-f": f.id }));
      }
      if (!f.quote) continue;
    }

    const done =
      decided && (f.state === "accepted" || f.state === "edited") && (f.action === "replace" || f.action === "replace_all");
    const ranges = done
      ? f.finalText
        ? rangesOf(blocks, { block: f.block, quote: f.finalText, action: "replace" })
        : []
      : f.quote
        ? rangesOf(blocks, f)
        : [];
    if (!ranges.length && !f.quote && f.joinsTo === null && f.action === "note") {
      const b = blocks[f.block];
      if (b)
        out.push(
          Decoration.node(b.start - 1, b.end + 1, { class: `fb ${rateClass(f)}${decided ? " done" : ""}${on}`, "data-f": f.id }),
        );
    }
    for (const r of ranges) {
      if (decided) {
        out.push(Decoration.inline(r.from, r.to, { class: `fd done ${f.state}${on}`, "data-f": f.id }));
        continue;
      }
      const change = f.action === "replace" || f.action === "replace_all";
      // In a copy edit every change shows in place. Elsewhere the rewrite appears only for the one being looked at.
      const show = change && (active || (f.desk === "copy" && !s.quiet));
      const kind = f.desk === "copy" ? (f.tone === "note" ? "flag" : f.tone) : rateClass(f);
      out.push(
        Decoration.inline(r.from, r.to, {
          nodeName: show ? "del" : "span",
          class: `${f.desk === "copy" ? "ch" : "fd"} ${kind}${s.quiet && !active ? " quiet" : ""}${on}`,
          "data-f": f.id,
        }),
      );
      if (show && text)
        out.push(
          Decoration.widget(r.to, () => el("ins", `chi${on}`, text, f.id), {
            side: -1,
            key: `i-${f.id}-${r.from}-${text}-${active}`,
            ignoreSelection: true,
            marks: [],
          }),
        );
    }
  }
  return DecorationSet.create(doc, out);
}

export const FindingMarks = Extension.create({
  name: "findingMarks",
  addProseMirrorPlugins() {
    return [
      new Plugin<{ state: MarksState; set: DecorationSet }>({
        key: marksKey,
        state: {
          init: (_c, st) => ({
            state: { findings: [], then: [], active: null, chosen: {}, quiet: false, flow: false },
            set: DecorationSet.create(st.doc, []),
          }),
          apply(tr, prev) {
            const next = (tr.getMeta(marksKey) as MarksState | undefined) ?? prev.state;
            if (next === prev.state && !tr.docChanged) return prev;
            return { state: next, set: drawMarks(tr.doc, next) };
          },
        },
        props: { decorations: (st) => marksKey.getState(st)?.set },
      }),
    ];
  },
});
