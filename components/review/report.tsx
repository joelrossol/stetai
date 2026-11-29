"use client";

import { useState } from "react";
import { CATEGORIES, DESKS, EMPHASIS, PIECE_TYPES, type Desk, type Rating } from "@/lib/catalog";
import type { Finding, Piece, Review } from "@/lib/types";
import { DrawerButton, Frame } from "../frame";
import { DocIcon, Icon } from "../icons";
import { JobNotice } from "../jobs";
import { go } from "../router";
import { useStore } from "../store";
import { Rate, RATE_CLASS, when } from "../ui";
import { ReviewSwitch } from ".";

type Live = Rating | "Addressed" | "Flagged";
const ORDER: Live[] = ["Must fix", "Needs work", "Flagged", "Solid", "Addressed", "Strong"];

/**
 * A category's rating, taking into account what the writer has done since. Once every problem found in it has been
 * decided, it counts as addressed, or as flagged if some were put off.
 */
export function liveRating(category: string, report: Review | undefined, reviews: Review[], findings: Finding[]): Live | null {
  const desk = CATEGORIES.find((c) => c.name === category)!.desk;
  const review = reviews.find((r) => r.kind === desk);
  const base = report?.ratings.find((r) => r.category === category)?.rating;
  const mine = findings.filter((f) => f.reviewId === review?.id && f.category === category);
  const worst = (list: Finding[]): Rating | null =>
    (["Must fix", "Needs work", "Solid", "Strong"] as Rating[]).find((r) => list.some((f) => f.rating === r)) ?? null;
  const problems = mine.filter((f) => f.rating === "Must fix" || f.rating === "Needs work");
  const start = base ?? worst(mine);
  if (!start) return null;
  if ((start === "Must fix" || start === "Needs work") && problems.length && problems.every((f) => f.state !== "open"))
    return problems.some((f) => f.state === "flagged") ? "Flagged" : "Addressed";
  return start;
}

export function Report({ piece }: { piece: Piece }) {
  const { reviews, findings } = useStore((s) => s.reviews[piece.id]);
  const job = useStore((s) => s.boot!.jobs.find((j) => j.pieceId === piece.id && j.kind === "report"));
  const standard = useStore((s) => s.boot!.settings.standard);
  const { ask } = useStore.getState();
  const [only, setOnly] = useState(false);
  const report = reviews.find((r) => r.kind === "report");
  const rated = CATEGORIES.map((c) => ({
    ...c,
    rating: liveRating(c.name, report, reviews, findings),
    verdict: report?.ratings.find((r) => r.category === c.name)?.verdict ?? "",
  }));
  const count = (r: Live) => rated.filter((c) => c.rating === r).length;
  const worst = (d: Desk) => ORDER.find((r) => rated.some((c) => c.desk === d && c.rating === r)) ?? null;
  const key = EMPHASIS[piece.type];
  const run = () => void ask({ kind: "report", pieceId: piece.id });
  const blocked = count("Must fix");

  return (
    <Frame
      subKind="wide"
      subLabel="Reviews"
      sub={
        <>
          <div className="rl-h">
            <ReviewSwitch id={piece.id} value="report" />
            {report && (
              <p className="sumr">
                {blocked
                  ? `${blocked === 1 ? "One thing" : `${blocked} things`} must be fixed before this runs.`
                  : "Nothing is blocking this."}{" "}
                {count("Needs work") > 0 && `${count("Needs work")} more could be better.`}
              </p>
            )}
          </div>
          <div className="sub-s">
            <div className="rg">Reviews</div>
            {(Object.keys(DESKS) as Desk[]).map((k) => {
              const n = CATEGORIES.filter((c) => c.desk === k).length;
              const w = worst(k);
              const left = findings.filter(
                (f) => f.desk === k && f.state === "open" && (f.rating === "Must fix" || f.rating === "Needs work"),
              ).length;
              return (
                <button key={k} className="ri" data-d="pending" onClick={() => go(`/pieces/${piece.id}/review/${k}`)}>
                  <span className={`st ${w ? RATE_CLASS[w] : ""}`} />
                  <span className="k">{DESKS[k].name}</span>
                  <span className="s">
                    {reviews.some((r) => r.kind === k)
                      ? left
                        ? `${left} to look at`
                        : "All looked at"
                      : `${n} ${n === 1 ? "check" : "checks"}, not run yet`}
                  </span>
                </button>
              );
            })}
          </div>
        </>
      }
    >
      <div className="bar rbar">
        <DrawerButton label="Reviews" />
        <div className="dtitle">
          <b>Full editorial report</b>
          <span className="muted hide-s">Held to the standard of {standard.toLowerCase()}</span>
        </div>
        <span className="sp1" />
        {report && (
          <label className="only hide-s">
            <input type="checkbox" checked={only} onChange={(e) => setOnly(e.target.checked)} /> Only what needs work
          </label>
        )}
        {report && !job && (
          <button className="pill line" onClick={run}>
            Run again
          </button>
        )}
        <button className="pill primary" onClick={() => go(`/pieces/${piece.id}`)}>
          Done
        </button>
      </div>
      {job ? (
        <JobNotice job={job} big />
      ) : !report ? (
        <div className="loading">
          <p>Full editorial report</p>
          <span className="muted">Claude reads the piece and rates it on all 18 checks.</span>
          <button className="pill primary" disabled={!piece.words} onClick={run}>
            Run the report
          </button>
          {!piece.words && <span className="muted">Write something first.</span>}
        </div>
      ) : (
        <div className="scroll">
          <div className="rep">
            <header>
              <DocIcon type={piece.type} />
              <div>
                <p className="eyebrow">{piece.title || "Untitled"}</p>
                <h1>{report.headline}</h1>
                <p>{report.summary}</p>
                <p className="tally">
                  {ORDER.filter((r) => count(r) > 0).map((r) => (
                    <span key={r}>
                      <Rate value={r} /> {count(r)}
                    </span>
                  ))}
                </p>
              </div>
            </header>
            {(Object.keys(DESKS) as Desk[]).map((k) => {
              const list = rated.filter((c) => c.desk === k && (!only || c.rating === "Must fix" || c.rating === "Needs work"));
              if (!list.length) return null;
              return (
                <section key={k}>
                  <div className="rep-h">
                    <Icon name={k} />
                    <h2>{DESKS[k].name}</h2>
                    {key.includes(k) && <em>key for {PIECE_TYPES[piece.type].name.toLowerCase()}</em>}
                    <button className="txt" onClick={() => go(`/pieces/${piece.id}/review/${k}`)}>
                      {reviews.some((r) => r.kind === k) ? "Open review" : "Run review"}
                    </button>
                  </div>
                  {list.map((c) => (
                    <button key={c.name} className="rep-r" onClick={() => go(`/pieces/${piece.id}/review/${k}`)}>
                      <span className="rn">
                        <b>{c.name}</b>
                        <small>{c.q}</small>
                      </span>
                      <span className="rv">{c.verdict}</span>
                      {c.rating ? <Rate value={c.rating} /> : <span className="muted">Not rated</span>}
                    </button>
                  ))}
                </section>
              );
            })}
            <p className="muted small">
              Run {when(report.createdAt).toLowerCase()}. Ratings change as you work through the reviews.
            </p>
          </div>
        </div>
      )}
    </Frame>
  );
}
