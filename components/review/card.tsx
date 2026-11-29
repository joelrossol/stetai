"use client";

import { useEffect, useRef, useState } from "react";
import type { Finding, FindingState, SavedMeta } from "@/lib/types";
import { Icon } from "../icons";
import { useStore } from "../store";
import { IconButton, RATE_CLASS } from "../ui";

const DONE: Partial<Record<FindingState, string>> = {
  accepted: "Accepted",
  edited: "Changed to your wording",
  rejected: "Left as you wrote it",
  muted: "Left as you wrote it",
  flagged: "Flagged for you to fix",
  noted: "Noted",
};

interface Props {
  finding: Finding;
  title: string;
  rating: string;
  index: number;
  total: number;
  stale: boolean;
  chosen?: string;
  saved?: SavedMeta;
  stats: { grade: number; average: number; longest: number } | null;
  places: number;
  rule: string | null;
  onStep: (n: number) => void;
  onAccept: () => void;
  onDecide: (s: FindingState, text?: string) => void;
  onChoose: (text: string) => void;
  onReopen: () => void;
  onStop: () => void;
  onKeepRule: () => void;
  onResize: () => void;
}

/** One suggestion: what it is, why, and what the writer can do with it. */
export function Card(p: Props) {
  const f = p.finding;
  const copy = f.desk === "copy";
  const change = f.action === "replace" || f.action === "replace_all";
  const insert = f.action === "insert_before" || f.action === "insert_after";
  const proposes = change || insert;
  const text = p.chosen ?? f.text;
  const problem = f.rating === "Needs work" || f.rating === "Must fix";
  const decided = f.state !== "open";
  const [open, setOpen] = useState<"alts" | "edit" | null>(
    insert && f.alternatives.length > 0 && /hook/i.test(f.label) && !decided ? "alts" : null,
  );
  const [draft, setDraft] = useState(text);
  const [asking, setAsking] = useState(false);
  const job = useStore((s) => s.boot!.jobs.find((j) => j.kind === "alternative" && j.input.findingId === f.id));
  const ask = useStore((s) => s.ask);
  const area = useRef<HTMLTextAreaElement>(null);
  const { onResize, onChoose } = p;

  useEffect(() => onResize(), [open, f.alternatives.length, onResize]);
  useEffect(() => {
    const on = (e: Event) => {
      const k = (e as CustomEvent<string>).detail;
      if (k === "v" && f.alternatives.length) setOpen((o) => (o === "alts" ? null : "alts"));
      if (k === "e" && proposes) setOpen((o) => (o === "edit" ? null : "edit"));
      const alt = "123".includes(k) && open === "alts" ? f.alternatives[Number(k) - 1] : undefined;
      if (alt) {
        onChoose(alt.text);
        setDraft(alt.text);
        setOpen(null);
      }
    };
    window.addEventListener("stet-card", on);
    return () => window.removeEventListener("stet-card", on);
  }, [f, open, proposes, onChoose]);
  useEffect(() => {
    if (open === "edit") area.current?.select();
  }, [open]);

  const kind = copy ? (f.tone === "error" ? "Error" : f.tone === "style" ? "Style" : "Just a note") : p.rating;
  const cls = copy ? (f.tone === "error" ? "error" : f.tone === "note" ? "nw" : "") : RATE_CLASS[f.rating];

  return (
    <>
      <div className="hd">
        <span className="kd">{p.title}</span>
        <span className={`ty ${cls}`}>{kind}</span>
        <span className="n">
          {p.index} / {p.total}
        </span>
        <IconButton icon="up" label="Previous" onClick={() => p.onStep(-1)} />
        <IconButton icon="down" label="Next" onClick={() => p.onStep(1)} />
      </div>
      {change ? (
        <div className="df">
          <del>{f.quote}</del>
          <ins>
            {p.chosen && <b>Your pick</b>}
            {(decided && f.finalText !== null ? f.finalText : text) || <i>Removed</i>}
          </ins>
          {p.places > 1 && !decided && <span className="spots">Fixes all {p.places} places</span>}
        </div>
      ) : (
        f.quote && (
          <div className="df">
            <q>{f.quote}</q>
          </div>
        )
      )}
      <p className="why">{f.why}</p>
      {f.scale && (
        <div className="scale" role="img" aria-label={f.scale.labels[f.scale.at]}>
          {f.scale.labels.map((l, i) => (
            <span key={l} className={i === f.scale!.at ? "on" : ""}>
              {l}
            </span>
          ))}
        </div>
      )}
      {p.stats && (
        <p className="spots pad">
          School grade about {p.stats.grade} by a standard formula. Average sentence {p.stats.average} words, longest{" "}
          {p.stats.longest}.
        </p>
      )}
      {insert && (
        <div className="df sug">
          <ins>
            <b>{p.chosen ? "Your pick" : f.action === "insert_before" ? "Open with" : "Add"}</b>
            {decided && f.finalText !== null ? f.finalText : text}
          </ins>
        </div>
      )}
      {f.action === "link" && p.saved && (
        <div className="df sug">
          <ins>
            <b>From your library</b>
            {p.saved.title}
            <span className="spots">
              <br />
              {p.saved.source}
            </span>
          </ins>
        </div>
      )}
      {decided ? (
        <div className="dec">
          <b>{DONE[f.state]}</b>
          <button className="txt" onClick={p.onReopen}>
            Change my mind
          </button>
        </div>
      ) : p.stale ? (
        <div className="dec stale">
          <span>You’ve rewritten this part since the review.</span>
          <button className="txt" onClick={() => p.onDecide("rejected")}>
            Dismiss
          </button>
        </div>
      ) : proposes ? (
        <>
          <div className="go">
            <button className="pill line" onClick={() => p.onDecide("rejected")}>
              Reject <kbd>R</kbd>
            </button>
            <button className="pill primary" onClick={p.onAccept}>
              Accept <kbd>A</kbd>
            </button>
          </div>
          <div className="more">
            <button aria-expanded={open === "alts"} onClick={() => setOpen(open === "alts" ? null : "alts")}>
              Alternatives <kbd>V</kbd>
            </button>
            <button aria-expanded={open === "edit"} onClick={() => setOpen(open === "edit" ? null : "edit")}>
              Edit <kbd>E</kbd>
            </button>
            <button onClick={() => p.onDecide("flagged")}>
              Just flag <kbd>F</kbd>
            </button>
          </div>
        </>
      ) : f.action === "link" ? (
        <div className="go">
          <button className="pill line" onClick={() => p.onDecide("rejected")}>
            Not needed <kbd>R</kbd>
          </button>
          <button className="pill primary" onClick={p.onAccept}>
            Link it <kbd>A</kbd>
          </button>
        </div>
      ) : problem ? (
        <div className="go">
          <button className="pill line" onClick={() => p.onDecide("rejected")}>
            {copy ? "Leave it" : "Disagree"} <kbd>R</kbd>
          </button>
          <button className="pill lime" onClick={() => p.onDecide("flagged")}>
            <Icon name="flag" />
            Fix later <kbd>F</kbd>
          </button>
        </div>
      ) : (
        <div className="go one">
          <button className="pill line" onClick={p.onAccept}>
            Got it <kbd>A</kbd>
          </button>
        </div>
      )}
      {!decided && open === "alts" && (
        <div className="alts">
          {f.alternatives.map((a, i) => (
            <button
              key={i}
              className="alt"
              onClick={() => {
                p.onChoose(a.text);
                setDraft(a.text);
                setOpen(null);
              }}
            >
              <span className="l">{a.label}</span>
              <span className="x">{a.text}</span>
            </button>
          ))}
          {p.chosen && p.chosen !== f.text && (
            <button
              className="alt"
              onClick={() => {
                p.onChoose(f.text);
                setDraft(f.text);
              }}
            >
              <span className="l">First</span>
              <span className="x">{f.text || "Removed"}</span>
            </button>
          )}
          {job ? (
            <p className="muted pad">
              {job.runner === "connector" && job.status === "queued"
                ? "Waiting for Claude. Say “Do my waiting Stet requests.”"
                : "Claude is writing another"}
            </p>
          ) : (
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                const request = String(new FormData(e.currentTarget).get("r")).trim();
                if (!request) return;
                setAsking(true);
                await ask({ kind: "alternative", pieceId: f.pieceId, findingId: f.id, request });
                setAsking(false);
              }}
            >
              <input className="ask" name="r" placeholder="Or ask for something else" aria-label="Ask for a different version" />
              <button className="txt" disabled={asking}>
                Ask
              </button>
            </form>
          )}
        </div>
      )}
      {!decided && open === "edit" && (
        <form
          className="ed"
          onSubmit={(e) => {
            e.preventDefault();
            p.onDecide("edited", draft.trim());
          }}
        >
          <textarea
            ref={area}
            rows={3}
            autoFocus
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            aria-label="Your wording"
            onKeyDown={(e) => {
              if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) {
                e.preventDefault();
                p.onDecide("edited", draft.trim());
              }
              if (e.key === "Escape") {
                e.stopPropagation();
                setOpen(null);
              }
            }}
          />
          <div>
            <button type="button" className="pill line" onClick={() => setOpen(null)}>
              Cancel
            </button>
            <button className="pill primary">Use this</button>
          </div>
        </form>
      )}
      {p.rule && (
        <div className="ask-rule">
          <p>You keep rejecting “{p.rule}” edits. Stop suggesting them?</p>
          <div>
            <button className="txt" onClick={p.onStop}>
              Stop
            </button>
            <button className="txt" onClick={p.onKeepRule}>
              Keep suggesting
            </button>
          </div>
        </div>
      )}
    </>
  );
}
