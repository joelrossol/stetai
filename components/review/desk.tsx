"use client";

import { EditorContent, useEditor } from "@tiptap/react";
import { closeHistory } from "@tiptap/pm/history";
import { DOMSerializer, type Node as PMNode } from "@tiptap/pm/model";
import { EditorState } from "@tiptap/pm/state";
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { DESKS, type Desk } from "@/lib/catalog";
import { applyFinding, insertBlock, liveBlocks, rangesOf, revertFinding } from "@/lib/doc/apply";
import { placed } from "@/lib/doc/follow";
import { docText, type DocNode } from "@/lib/doc/model";
import type { Finding, FindingState, Piece } from "@/lib/types";
import { safeUrl } from "@/lib/url";
import { api } from "../api";
import { extensions } from "../editor/extensions";
import { FindingMarks, marksKey, type MarksState } from "../editor/finding-marks";
import { DrawerButton, Frame } from "../frame";
import { Icon } from "../icons";
import { JobNotice } from "../jobs";
import { go } from "../router";
import { say, useStore } from "../store";
import { IconButton, RATE_CLASS, Seg, Wait } from "../ui";
import { Card } from "./card";
import { ReviewSwitch } from ".";
import { readingStats } from "./stats";

type Mode = "original" | "marked" | "clean";
type Pass = "all" | "error" | "style";
const ICONS: Partial<Record<FindingState, string>> = {
  accepted: "check",
  edited: "check",
  noted: "check",
  rejected: "x",
  muted: "x",
  flagged: "flag",
};

/** A fix is worth stopping at. A note that something works is not. */
const needsDecision = (f: Finding) => f.action !== "note" || f.rating === "Needs work" || f.rating === "Must fix";
const NOTHING: string[] = [];
const changed = (s: FindingState) => s === "accepted" || s === "edited";

export function DeskReview({ piece, desk }: { piece: Piece; desk: Desk }) {
  const id = piece.id;
  const data = useStore((s) => s.reviews[id]);
  const job = useStore((s) => s.boot!.jobs.find((j) => j.pieceId === id && j.kind === "review" && j.input.desk === desk));
  const savedItems = useStore((s) => s.boot!.saved);
  const { ask, decide, edit, loadReviews } = useStore.getState();
  const review = data.reviews.find((r) => r.kind === desk);
  const then = review?.blocks ?? NOTHING;
  const all = useMemo(() => data.findings.filter((f) => f.reviewId === review?.id), [data.findings, review?.id]);

  const [pass, setPass] = useState<Pass>("all");
  const [only, setOnly] = useState(false);
  const [mode, setMode] = useState<Mode>("marked");
  const [quiet, setQuiet] = useState(false);
  const [active, setActive] = useState<string | null>(null);
  const [chosen, setChosen] = useState<Record<string, string>>({});
  const [rule, setRule] = useState<string | null>(null);
  const [done, setDone] = useState(false);
  const [tick, setTick] = useState(0);
  const undoStack = useRef<{ ids: string[]; touched: boolean }[]>([]);
  const asked = useRef(new Set<string>());

  const set = useMemo(
    () =>
      all.filter(
        (f) =>
          (pass === "all" || (pass === "error" ? f.tone === "error" : f.tone !== "error")) && (!only || f.rating !== "Strong"),
      ),
    [all, pass, only],
  );
  const current = set.find((f) => f.id === active) ?? set.find((f) => f.state === "open" && needsDecision(f)) ?? set[0] ?? null;
  const open = set.filter((f) => f.state === "open" && needsDecision(f));

  const [initial] = useState<DocNode>(piece.doc);
  const ext = useMemo(() => [...extensions(""), FindingMarks], []);
  const editor = useEditor({
    extensions: ext,
    content: initial,
    editable: false,
    immediatelyRender: false,
    onUpdate: ({ editor: e }) => {
      edit(id, { doc: e.getJSON() as DocNode });
      setTick((t) => t + 1);
    },
    editorProps: { attributes: { class: "prose", "aria-label": "Piece text" } },
  });

  // Draws the marks whenever what they show changes.
  useEffect(() => {
    if (!editor) return;
    const st: MarksState = {
      findings: mode === "marked" ? set : [],
      then,
      active: current?.id ?? null,
      chosen,
      quiet,
      flow: desk === "flow",
    };
    editor.view.dispatch(editor.state.tr.setMeta(marksKey, st));
  }, [editor, set, then, current?.id, chosen, quiet, mode, desk]);

  /** Suggestions whose words have been rewritten since the review. */
  const stale = useMemo(() => {
    void tick;
    if (!editor) return new Set<string>();
    const blocks = liveBlocks(editor.state.doc);
    const gone = (f: Finding) =>
      f.quote
        ? !rangesOf(blocks, f).length
        : f.joinsTo !== null && (f.block < 0 || f.joinsTo < 0)
          ? true
          : !insertBlock(blocks, f);
    return new Set(
      placed(set, then, blocks)
        .filter((f) => f.state === "open" && gone(f))
        .map((f) => f.id),
    );
  }, [editor, set, then, tick]);

  const scroller = useRef<HTMLDivElement>(null);
  const cards = useRef<HTMLDivElement>(null);
  const cardEl = useRef<HTMLDivElement>(null);

  const markEl = useCallback(
    (fid: string | undefined) =>
      fid ? (scroller.current?.querySelector(`.ProseMirror [data-f="${fid}"]`) as HTMLElement | null) : null,
    [],
  );
  const place = useCallback(() => {
    const el = markEl(current?.id);
    if (!cardEl.current || !cards.current) return;
    const r = el?.getClientRects()[0] ?? el?.getBoundingClientRect();
    cardEl.current.style.top = r ? `${Math.max(0, r.top - cards.current.getBoundingClientRect().top - 18)}px` : "0px";
  }, [current?.id, markEl]);
  const reveal = useCallback(
    (fid: string | undefined, smooth = true) => {
      const el = markEl(fid);
      const box = scroller.current;
      if (!el || !box) return;
      box.scrollTo({
        top:
          box.scrollTop +
          el.getBoundingClientRect().top -
          box.getBoundingClientRect().top -
          box.clientHeight * (window.innerWidth <= 940 ? 0.16 : 0.3),
        behavior: smooth ? "smooth" : "instant",
      });
    },
    [markEl],
  );

  useLayoutEffect(() => {
    place();
  });
  useEffect(() => {
    window.addEventListener("resize", place);
    void document.fonts?.ready.then(place);
    return () => window.removeEventListener("resize", place);
  }, [place]);
  // The first suggestion is brought into view once the text is drawn.
  const firstShown = useRef(false);
  useEffect(() => {
    if (!editor || !current || firstShown.current) return;
    const t = setTimeout(() => {
      firstShown.current = true;
      reveal(current.id, false);
      place();
    }, 80);
    return () => clearTimeout(t);
  }, [editor, current, reveal, place]);

  const goTo = useCallback(
    (fid: string) => {
      setActive(fid);
      setDone(false);
      if (mode !== "marked") setMode("marked");
      requestAnimationFrame(() => requestAnimationFrame(() => reveal(fid)));
    },
    [mode, reveal],
  );
  const step = useCallback(
    (n: number) => {
      const i = set.findIndex((f) => f.id === current?.id);
      if (set.length) goTo(set[(i + n + set.length) % set.length].id);
    },
    [set, current?.id, goTo],
  );

  const linkFor = useCallback(
    (f: Finding) => {
      const url = safeUrl(savedItems.find((s) => s.id === f.savedId)?.url ?? "");
      return url && editor ? { url, mark: editor.schema.marks.link } : undefined;
    },
    [savedItems, editor],
  );

  /** Makes one change to the document, as its own step in the undo history. */
  const apply = useCallback(
    (f: Finding, text: string): boolean => {
      if (!editor) return false;
      const tr = closeHistory(editor.state.tr);
      if (!applyFinding(tr, f, text, then, linkFor(f))) return false;
      if (tr.docChanged) editor.view.dispatch(tr);
      return true;
    },
    [editor, linkFor, then],
  );

  const next = useCallback(
    (after: Finding, taken: string[]) => {
      const rest = set.filter((f) => f.state === "open" && needsDecision(f) && !taken.includes(f.id));
      const i = set.findIndex((f) => f.id === after.id);
      const n = rest.find((f) => set.indexOf(f) > i) ?? rest[0];
      if (n) goTo(n.id);
      else setDone(true);
    },
    [set, goTo],
  );

  const settle = useCallback(
    (f: Finding, state: FindingState, text?: string) => {
      if (f.state !== "open") return;
      let final: string | null = null;
      let touched = false;
      if (changed(state) && f.action !== "note") {
        final = text ?? chosen[f.id] ?? f.text;
        if (!apply(f, final)) return say("Those words have changed since the review, so this no longer fits.");
        touched = true;
        if (f.savedId) void api(`/api/saved/${f.savedId}/use`, { body: { pieceId: id } }).catch(() => null);
      }
      undoStack.current.push({ ids: [f.id], touched });
      void decide(f, state, final);
      setRule(null);
      // Turning down the same kind of edit twice offers to stop it.
      if (state === "rejected" && f.desk === "copy" && f.tone === "style" && !asked.current.has(f.label)) {
        const no = all.filter((x) => x.label === f.label && x.state === "rejected" && x.id !== f.id).length + 1;
        if (no >= 2) {
          asked.current.add(f.label);
          setRule(f.label);
        }
      }
      next(f, [f.id]);
    },
    [apply, chosen, decide, id, all, next],
  );

  const accept = useCallback(
    () => current && settle(current, current.action === "note" ? "noted" : "accepted"),
    [current, settle],
  );
  const undo = useCallback(() => {
    const last = undoStack.current.pop();
    if (!last) return say("Nothing to undo");
    if (last.touched) editor?.commands.undo();
    for (const fid of last.ids) {
      const f = all.find((x) => x.id === fid);
      if (f) void decide(f, "open");
    }
    setRule(null);
    goTo(last.ids[0]);
  }, [all, decide, editor, goTo]);

  const reopen = (f: Finding) => {
    if (changed(f.state) && editor) {
      const tr = closeHistory(editor.state.tr);
      if (!revertFinding(tr, f, then, editor.schema.marks.link))
        return say(
          f.action === "replace_all"
            ? "Use Undo for a change made throughout."
            : "Those words have been edited since. Change them by hand.",
        );
      if (tr.docChanged) editor.view.dispatch(tr);
    }
    undoStack.current = undoStack.current.filter((u) => !u.ids.includes(f.id));
    void decide(f, "open");
    setDone(false);
  };

  const acceptErrors = () => {
    const list = set.filter((f) => f.tone === "error" && f.state === "open" && !stale.has(f.id));
    if (!editor || !list.length) return;
    // All of them go in as one step, so one undo takes them all back.
    const tr = closeHistory(editor.state.tr);
    const took = list.filter((f) => applyFinding(tr, f, chosen[f.id] ?? f.text, then, linkFor(f)));
    if (tr.docChanged) editor.view.dispatch(tr);
    took.forEach((f) => void decide(f, "accepted", chosen[f.id] ?? f.text));
    undoStack.current.push({ ids: took.map((f) => f.id), touched: tr.docChanged });
    say(`Accepted ${took.length} ${took.length === 1 ? "error" : "errors"}`, "Undo", () => undoRef.current());
    if (took.length)
      next(
        took[took.length - 1],
        took.map((f) => f.id),
      );
  };
  const undoRef = useRef(undo);
  useEffect(() => {
    undoRef.current = undo;
  }, [undo]);

  const stopSuggesting = async () => {
    const label = rule!;
    const list = all.filter((f) => f.label === label && f.state === "open");
    list.forEach((f) => void decide(f, "muted"));
    undoStack.current.push({ ids: list.map((f) => f.id), touched: false });
    setRule(null);
    const { boot, patchBoot } = useStore.getState();
    const house = [...boot!.settings.house, `Don’t suggest “${label}” edits.`];
    patchBoot({ settings: { ...boot!.settings, house } });
    await api("/api/settings", { method: "PATCH", body: { house } }).catch(() => null);
    say(`Added to your house style`);
    if (current && list.some((f) => f.id === current.id))
      next(
        current,
        list.map((f) => f.id),
      );
  };

  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      const t = e.target instanceof Element ? e.target : document.body;
      if (t.closest("input, textarea, select, dialog, .sp") || e.metaKey || e.ctrlKey || e.altKey) return;
      const k = e.key.toLowerCase();
      if (k === "j" || k === "arrowdown") {
        e.preventDefault();
        step(1);
      } else if (k === "k" || k === "arrowup") {
        e.preventDefault();
        step(-1);
      } else if (k === "u") undo();
      else if (k === "escape") go(`/pieces/${id}`);
      else if (mode === "marked" && current?.state === "open" && !done) {
        if (k === "a" && !stale.has(current.id)) accept();
        if (k === "r") settle(current, "rejected");
        if (k === "f") settle(current, "flagged");
        if (k === "v" || k === "e") {
          e.preventDefault();
          window.dispatchEvent(new CustomEvent("stet-card", { detail: k }));
        }
        if ("123".includes(k)) window.dispatchEvent(new CustomEvent("stet-card", { detail: k }));
      }
    };
    document.addEventListener("keydown", key);
    return () => document.removeEventListener("keydown", key);
  }, [step, undo, accept, settle, current, mode, done, id, stale]);

  const runReview = () => void ask({ kind: "review", pieceId: id, desk });
  // New results arrive while this screen is open.
  useEffect(() => {
    const on = () => void loadReviews(id);
    window.addEventListener("stet-job", on);
    return () => window.removeEventListener("stet-job", on);
  }, [id, loadReviews]);

  const cats = [...new Set(set.map((f) => f.category))];
  const groups: [string, Finding[]][] =
    desk === "copy"
      ? [
          ["Errors", set.filter((f) => f.tone === "error")],
          ["Style", set.filter((f) => f.tone !== "error")],
        ]
      : cats.map((c) => [c, set.filter((f) => f.category === c)]);
  const decided = set.filter((f) => f.state !== "open").length;
  /** Joins are named by where their paragraphs are now. */
  const joins = useMemo(() => {
    void tick;
    const names = new Map<string, string>();
    if (!editor) return names;
    const blocks = liveBlocks(editor.state.doc);
    const nth = (block: number) => blocks.slice(0, block + 1).filter((b) => b.type === "paragraph" && b.text.trim()).length;
    for (const f of placed(set, then, blocks))
      if (f.joinsTo !== null)
        names.set(
          f.id,
          f.block < 0 || f.joinsTo < 0 ? "A paragraph that’s gone" : `Paragraph ${nth(f.block)} to ${nth(f.joinsTo)}`,
        );
    return names;
  }, [editor, set, then, tick]);
  const labelOf = (f: Finding) => joins.get(f.id) ?? f.label;
  const stateName = (f: Finding) =>
    f.joinsTo !== null
      ? f.rating === "Strong" || f.rating === "Solid"
        ? "Follows"
        : f.rating === "Needs work"
          ? "Weak"
          : "Jump"
      : f.rating;
  const errorsLeft = set.filter((f) => f.tone === "error" && f.state === "open").length;

  const list = review && (
    <>
      <div className="rl-h">
        <ReviewSwitch id={id} value={desk} />
        {desk === "copy" ? (
          <>
            <Seg
              className="full"
              label="Depth"
              value={pass}
              onChange={setPass}
              options={[
                ["all", "Both"],
                ["error", "Proofread"],
                ["style", "Line edit"],
              ]}
            />
            <p className="cnt">
              {decided} of {set.length} decided
            </p>
          </>
        ) : (
          <>
            <p className="sumr">{review.summary}</p>
            <label className="only">
              <input type="checkbox" checked={only} onChange={(e) => setOnly(e.target.checked)} /> Hide what’s already strong
            </label>
          </>
        )}
        {review.dropped > 0 && (
          <p className="cnt">
            {review.dropped} {review.dropped === 1 ? "suggestion" : "suggestions"} didn’t match your text and were left out.
          </p>
        )}
      </div>
      <div className="sub-s">
        {groups.map(
          ([name, fs]) =>
            fs.length > 0 && (
              <div key={name}>
                <div className="rg">
                  {name}
                  {name === "Errors" && desk === "copy" && errorsLeft > 0 && (
                    <button onClick={acceptErrors}>Accept all {errorsLeft}</button>
                  )}
                </div>
                {fs.map((f) => (
                  <button
                    key={f.id}
                    className="ri"
                    data-d={f.state === "open" ? "pending" : f.state}
                    aria-current={f.id === current?.id}
                    onClick={() => goTo(f.id)}
                  >
                    <span className={`st ${f.state === "open" && desk !== "copy" ? RATE_CLASS[f.rating] : ""}`}>
                      {f.state !== "open" && <Icon name={ICONS[f.state] ?? "check"} />}
                    </span>
                    <span className="k">
                      {labelOf(f)}
                      {f.action === "replace_all" && <em>throughout</em>}
                    </span>
                    <span className="s">{stale.has(f.id) ? "Text has changed" : desk === "copy" ? f.quote : stateName(f)}</span>
                  </button>
                ))}
              </div>
            ),
        )}
      </div>
    </>
  );

  return (
    <Frame
      subKind="wide"
      subLabel="Findings"
      sub={
        list || (
          <div className="rl-h">
            <ReviewSwitch id={id} value={desk} />
          </div>
        )
      }
    >
      <div className="bar rbar">
        <DrawerButton label="Findings" />
        {review && !job && desk === "copy" ? (
          <Seg
            label="View"
            value={mode}
            onChange={setMode}
            options={[
              ["original", "Original"],
              ["marked", "Marked up"],
              ["clean", "Clean"],
            ]}
          />
        ) : (
          <div className="dtitle">
            <b>{DESKS[desk].name}</b>
            <span className="muted hide-s">{DESKS[desk].q}</span>
          </div>
        )}
        {mode !== "marked" && (
          <span className="muted hide-s">
            {mode === "clean" ? "Undecided edits are shown as accepted" : "As it was before you accepted anything"}
          </span>
        )}
        <span className="sp1" />
        {review && !job && (
          <>
            {desk === "copy" && (
              <button className="pill line hide-s" aria-pressed={quiet} onClick={() => setQuiet(!quiet)}>
                {quiet ? "Show every mark" : "Quiet marks"}
              </button>
            )}
            <IconButton icon="undo" label="Undo last decision" onClick={undo} />
            <button className="pill line hide-s" onClick={runReview}>
              Run again
            </button>
          </>
        )}
        <button className="pill line hide-s" onClick={() => go(`/pieces/${id}/review/report`)}>
          Report
        </button>
        <button className="pill primary" onClick={() => go(`/pieces/${id}`)}>
          Done
        </button>
      </div>
      {job ? (
        <JobNotice job={job} big />
      ) : !review ? (
        <div className="loading">
          <p>{DESKS[desk].name}</p>
          <span className="muted">{DESKS[desk].q}</span>
          <button className="pill primary" disabled={!piece.words} onClick={runReview}>
            Run this review
          </button>
          {!piece.words && <span className="muted">Write something first.</span>}
        </div>
      ) : (
        <div className="rwrap">
          <div className="rscroll" ref={scroller}>
            <div className="rgrid">
              <div className="rcol">
                <h1 className="ttl">{piece.title || "Untitled"}</h1>
                {piece.dek && <p className="dek">{piece.dek}</p>}
                <div
                  data-desk={desk}
                  hidden={mode !== "marked"}
                  onClick={(e) => {
                    const f = (e.target as HTMLElement).closest<HTMLElement>("[data-f]");
                    if (f) goTo(f.dataset.f!);
                  }}
                >
                  <EditorContent editor={editor} />
                </div>
                {mode !== "marked" && editor && (
                  <Still
                    key={mode}
                    doc={mode === "clean" ? asIf(editor.state, set, chosen, then) : before(editor.state, all, then)}
                  />
                )}
              </div>
              <div className="rcol cards" ref={cards}>
                {mode === "marked" && done && open.length === 0 ? (
                  <Finished findings={set} desk={desk} id={id} onClean={desk === "copy" ? () => setMode("clean") : undefined} />
                ) : (
                  mode === "marked" &&
                  current && (
                    <div className="card" ref={cardEl}>
                      <Card
                        key={current.id}
                        finding={current}
                        title={labelOf(current)}
                        rating={stateName(current)}
                        index={set.indexOf(current) + 1}
                        total={set.length}
                        stale={stale.has(current.id)}
                        chosen={chosen[current.id]}
                        saved={savedItems.find((s) => s.id === current.savedId)}
                        stats={desk === "prose" && /reader level/i.test(current.label) ? readingStats(docText(piece.doc)) : null}
                        places={
                          current.action === "replace_all" && editor ? rangesOf(liveBlocks(editor.state.doc), current).length : 1
                        }
                        rule={rule}
                        onStep={step}
                        onAccept={accept}
                        onDecide={(s, t) => settle(current, s, t)}
                        onChoose={(t) => setChosen((c) => ({ ...c, [current.id]: t }))}
                        onReopen={() => reopen(current)}
                        onStop={() => void stopSuggesting()}
                        onKeepRule={() => setRule(null)}
                        onResize={place}
                      />
                    </div>
                  )
                )}
                {set.length === 0 && <p className="muted">Nothing to show here.</p>}
              </div>
            </div>
          </div>
        </div>
      )}
      {!editor && review && <Wait text="Opening" />}
    </Frame>
  );
}

function Finished({ findings, desk, id, onClean }: { findings: Finding[]; desk: Desk; id: string; onClean?: () => void }) {
  const n = (...s: FindingState[]) => findings.filter((f) => s.includes(f.state)).length;
  return (
    <div className="fin">
      <h2>{desk === "copy" ? "That’s every change." : "That’s everything here."}</h2>
      <ul>
        <li>
          <b>{n("accepted", "edited")}</b> accepted
        </li>
        <li>
          <b>{n("rejected", "muted")}</b> left as you wrote them
        </li>
        {n("flagged") > 0 && (
          <li>
            <b>{n("flagged")}</b> flagged for you to fix
          </li>
        )}
      </ul>
      <div className="acts">
        {onClean && (
          <button className="pill primary" onClick={onClean}>
            Read it clean
          </button>
        )}
        <button className={`pill ${onClean ? "line" : "primary"}`} onClick={() => go(`/pieces/${id}/review/report`)}>
          See the report
        </button>
      </div>
    </div>
  );
}

/** The piece as it would read if every open suggestion were accepted. The real document isn't touched. */
function asIf(state: EditorState, findings: Finding[], chosen: Record<string, string>, then: string[]): PMNode {
  const tr = EditorState.create({ doc: state.doc }).tr;
  for (const f of findings)
    if (f.state === "open" && (f.action === "replace" || f.action === "replace_all"))
      applyFinding(tr, f, chosen[f.id] ?? f.text, then);
  return tr.doc;
}

/** The piece with accepted suggestions put back. */
function before(state: EditorState, findings: Finding[], then: string[]): PMNode {
  const tr = EditorState.create({ doc: state.doc }).tr;
  for (const f of [...findings].reverse()) if (changed(f.state)) revertFinding(tr, f, then, state.schema.marks.link);
  return tr.doc;
}

function Still({ doc }: { doc: PMNode }) {
  const ref = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    ref.current!.replaceChildren(DOMSerializer.fromSchema(doc.type.schema).serializeFragment(doc.content));
  }, [doc]);
  return <div className="prose ProseMirror plain" ref={ref} />;
}
