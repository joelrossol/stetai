"use client";

import { useEffect, useState } from "react";
import { DESKS, type Desk } from "@/lib/catalog";
import { Frame } from "../frame";
import { go } from "../router";
import { fail, useStore } from "../store";
import { Wait } from "../ui";
import { DeskReview } from "./desk";
import { Report } from "./report";

/** Opens a piece for review. The document itself is the same one the editor uses. */
export function ReviewView({ id, desk }: { id: string; desk: string }) {
  const piece = useStore((s) => s.full[id]);
  const data = useStore((s) => s.reviews[id]);
  const epoch = useStore((s) => s.epoch[id] ?? 0);
  const [ready, setReady] = useState(false);
  useEffect(() => {
    const { open, flush, loadReviews } = useStore.getState();
    (async () => {
      await open(id);
      await flush(id);
      await loadReviews(id);
      setReady(true);
    })().catch((e) => {
      fail(e);
      go("/pieces", true);
    });
    return () => void useStore.getState().flush(id);
  }, [id]);
  if (!piece || !ready || !data)
    return (
      <Frame>
        <div className="page">
          <Wait text="Opening" />
        </div>
      </Frame>
    );
  if (desk in DESKS) return <DeskReview key={`${epoch}-${desk}`} piece={piece} desk={desk as Desk} />;
  return <Report piece={piece} />;
}

export function ReviewSwitch({ id, value }: { id: string; value: string }) {
  return (
    <div className="revsw">
      <button className="back" onClick={() => go(`/pieces/${id}`)}>
        ← Back to writing
      </button>
      <select
        className="sel big"
        aria-label="Switch review"
        value={value}
        onChange={(e) => go(`/pieces/${id}/review/${e.target.value}`)}
      >
        <option value="report">Full report</option>
        {(Object.keys(DESKS) as Desk[]).map((k) => (
          <option key={k} value={k}>
            {DESKS[k].name}
          </option>
        ))}
      </select>
    </div>
  );
}
