"use client";

import { useState } from "react";
import { PIECE_TYPES } from "@/lib/catalog";
import type { PieceMeta } from "@/lib/types";
import { api } from "./api";
import { Frame } from "./frame";
import { DocIcon, Icon, NewDocIcon } from "./icons";
import { SAMPLES_IN_STUDIO } from "./platform";
import { go } from "./router";
import { SavedCard } from "./saved";
import { fail, useStore } from "./store";
import { shortDate, when } from "./ui";

export function Tile({ piece }: { piece: PieceMeta }) {
  return (
    <button
      className="tile"
      draggable
      onDragStart={(e) => e.dataTransfer.setData("text/stet-piece", piece.id)}
      onClick={() => go(`/pieces/${piece.id}`)}
    >
      <DocIcon type={piece.type} idea={piece.status === "Idea"} />
      <span className="tt">{piece.title || "Untitled"}</span>
      <span className="ts">
        <span className="status" data-s={piece.status}>
          {piece.status === "Published" || piece.status === "Idea" ? PIECE_TYPES[piece.type].name : piece.status}
        </span>
        <span>{when(piece.updatedAt)}</span>
      </span>
    </button>
  );
}

export function NewTile() {
  const set = useStore((s) => s.set);
  return (
    <button className="tile" onClick={() => set({ dialog: "new" })}>
      <NewDocIcon />
      <span className="tt">New piece</span>
      <span className="ts">
        <span>Pick a type</span>
      </span>
    </button>
  );
}

function Welcome() {
  const load = useStore((s) => s.load);
  const set = useStore((s) => s.set);
  const [busy, setBusy] = useState(false);
  return (
    <section className="lead">
      <NewDocIcon />
      <div>
        <h1>Start something.</h1>
        <p className="last">
          Your pieces will live here.
          {SAMPLES_IN_STUDIO && " If you’d like to look around first, add a sample studio with a finished review to try."}
        </p>
        <div className="acts">
          <button className="pill primary" onClick={() => set({ dialog: "new" })}>
            <Icon name="plus" />
            New piece
          </button>
          {SAMPLES_IN_STUDIO && (
            <button
              className="pill line"
              disabled={busy}
              onClick={async () => {
                setBusy(true);
                try {
                  await api("/api/seed", { method: "POST" });
                  await load();
                } catch (e) {
                  fail(e);
                }
                setBusy(false);
              }}
            >
              {busy ? "Adding samples" : "Add sample studio"}
            </button>
          )}
        </div>
      </div>
    </section>
  );
}

export function Home() {
  const boot = useStore((s) => s.boot)!;
  const live = boot.pieces.filter((p) => !p.deletedAt).sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  const current = live.find((p) => p.status === "Revising" || p.status === "Draft" || p.status === "Ready") ?? live[0];
  const rest = live.filter((p) => p !== current).slice(0, 11);
  return (
    <Frame>
      <div className="scroll">
        <div className="home">
          {current ? (
            <section className="lead">
              <DocIcon type={current.type} />
              <div>
                <p className="eyebrow">Pick up where you left off</p>
                <h1>{current.title || "Untitled"}</h1>
                {current.excerpt && <p className="last">{current.excerpt}</p>}
                <div className="acts">
                  <button className="pill primary" onClick={() => go(`/pieces/${current.id}`)}>
                    <Icon name="pen" />
                    Keep writing
                  </button>
                  <button className="pill line" onClick={() => go(`/pieces/${current.id}/review/report`)}>
                    Review
                  </button>
                </div>
                <div className="facts">
                  <span>
                    <b>{current.words.toLocaleString()}</b> words
                  </span>
                  {current.due && (
                    <span>
                      Due <b>{shortDate(current.due)}</b>
                    </span>
                  )}
                  <span>{PIECE_TYPES[current.type].name}</span>
                </div>
              </div>
            </section>
          ) : (
            <Welcome />
          )}
          {live.length > 0 && (
            <section>
              <div className="h3">
                Your pieces
                <button className="txt" onClick={() => go("/pieces")}>
                  All {live.length}
                </button>
              </div>
              <div className="tiles">
                <NewTile />
                {rest.map((p) => (
                  <Tile key={p.id} piece={p} />
                ))}
              </div>
            </section>
          )}
          {boot.saved.length > 0 && (
            <section>
              <div className="h3">
                Saved lately
                <button className="txt" onClick={() => go("/saved")}>
                  All {boot.saved.length}
                </button>
              </div>
              <div className="sgrid four">
                {boot.saved.slice(0, 4).map((s) => (
                  <SavedCard key={s.id} item={s} />
                ))}
              </div>
            </section>
          )}
        </div>
      </div>
    </Frame>
  );
}
