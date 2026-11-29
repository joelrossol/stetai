"use client";

import { useRef } from "react";
import type { Piece } from "@/lib/types";
import { Icon } from "../icons";
import { fail, useStore } from "../store";
import { AutoText, shortDate } from "../ui";
import { uploadImage } from "./upload";

/** The top of a piece: title, subtitle and whatever else its type calls for. */
export function PieceHead({ piece, onEnter, readOnly }: { piece: Piece; onEnter?: () => void; readOnly?: boolean }) {
  const { edit } = useStore.getState();
  const byline = useStore((s) => s.boot!.settings.byline);
  const file = useRef<HTMLInputElement>(null);
  const set = (k: "title" | "dek" | "kicker" | "work" | "issue") => (v: string) => edit(piece.id, { [k]: v });
  const field = (k: "title" | "dek" | "kicker" | "work" | "issue", cls: string, label: string, placeholder: string) => {
    if (!readOnly)
      return (
        <AutoText
          className={cls}
          value={piece[k]}
          onChange={set(k)}
          onEnter={onEnter}
          label={label}
          placeholder={placeholder}
          autoFocus={k === "title" && !piece.title && !piece.words}
        />
      );
    if (!piece[k]) return null;
    return k === "title" ? <h1 className={cls}>{piece[k]}</h1> : <p className={cls}>{piece[k]}</p>;
  };
  const cover = piece.cover ? (
    <figure className="cover">
      <img src={piece.cover} alt="" />
      {!readOnly && (
        <button className="pill line sm" onClick={() => edit(piece.id, { cover: null })}>
          Remove cover
        </button>
      )}
    </figure>
  ) : readOnly ? null : (
    <>
      <button className="covadd" onClick={() => file.current?.click()}>
        <Icon name="img" />
        Add a cover image
      </button>
      <input
        ref={file}
        type="file"
        accept="image/*"
        hidden
        onChange={async (e) => {
          const f = e.target.files?.[0];
          e.target.value = "";
          if (!f) return;
          try {
            edit(piece.id, { cover: await uploadImage(f) });
          } catch (err) {
            fail(err);
          }
        }}
      />
    </>
  );
  const title = field("title", "ttl", "Title", "Untitled");
  const date = shortDate(piece.publishedAt ?? piece.due ?? piece.updatedAt);
  if (piece.type === "newspaper")
    return (
      <header>
        {field("kicker", "kick", "Section", "Section, such as Opinion")}
        {title}
        {field("dek", "dek", "Deck", "Add a deck, one or two lines under the headline")}
        <p className="by">
          {byline ? `By ${byline}` : "Add your byline in Settings"}
          <span>{date}</span>
        </p>
      </header>
    );
  if (piece.type === "blog")
    return (
      <header>
        {cover}
        {title}
        {field("dek", "dek", "Subtitle", "Add a subtitle")}
      </header>
    );
  if (piece.type === "newsletter")
    return (
      <header>
        <div className="iss">
          {field("issue", "issf", "Issue", "Issue number")}
          <span>{date}</span>
        </div>
        {title}
        {field("dek", "dek", "Preview line", "Add a preview line for the inbox")}
      </header>
    );
  return (
    <header>
      {readOnly
        ? piece.work && <p className="wrk">On {piece.work}</p>
        : field("work", "wrk", "Work discussed", "What it’s about: a film, book, show or essay")}
      {title}
      {field("dek", "dek", "Subtitle", "Add a subtitle")}
    </header>
  );
}
