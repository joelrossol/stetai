"use client";

import { useState } from "react";
import { DocIcon, Icon } from "./icons";
import { Dialog, IconButton } from "./ui";

/** The first screen, the bar over the demo, and the question before leaving it. The installed app uses these too. */

const reason = (e: unknown) => (e instanceof Error ? e.message : "Couldn’t do that. Try again.");

export function Welcome({
  onLook,
  onStart,
  note = "The demo is made up and saves nothing. Once you start, you won’t see it again.",
}: {
  onLook: () => Promise<void>;
  onStart: () => Promise<void>;
  note?: string;
}) {
  const [busy, setBusy] = useState<"look" | "start" | null>(null);
  const [error, setError] = useState("");
  const run = (what: "look" | "start", f: () => Promise<void>) => {
    setBusy(what);
    setError("");
    f().catch((e: unknown) => {
      setError(reason(e));
      setBusy(null);
    });
  };
  return (
    <main className="welcome">
      <div className="mark big">
        <span>
          Stet
          <i />
        </span>
      </div>
      <h1>A quiet place to write, with an editor when you want one.</h1>
      <p>
        Write, keep what you read, and have Claude review your work. Every suggested change comes with a reason, and nothing
        changes until you accept it.
      </p>
      <div className="wdocs" aria-hidden="true">
        <DocIcon type="blog" />
        <DocIcon type="newspaper" />
        <DocIcon type="newsletter" />
        <DocIcon type="criticism" />
      </div>
      <div className="wacts">
        <button id="start" className="pill primary" disabled={busy !== null} onClick={() => run("start", onStart)}>
          <Icon name="pen" />
          {busy === "start" ? "Starting" : "Start using Stet"}
        </button>
        <button id="look" className="pill line" disabled={busy !== null} onClick={() => run("look", onLook)}>
          {busy === "look" ? "Opening" : "Look around a demo"}
        </button>
      </div>
      {error ? (
        <p className="small bad" role="alert">
          {error}
        </p>
      ) : (
        <p className="muted small">{note}</p>
      )}
    </main>
  );
}

/** Stays over the demo so it's never mistaken for the real thing. */
export function DemoBar({ text, onStart }: { text: string; onStart?: () => void }) {
  return (
    <div className="demobar" role="status">
      <span>
        <b>You’re exploring a demo.</b> {text}
      </span>
      {onStart && (
        <button className="pill lime sm" onClick={onStart}>
          Start using Stet
        </button>
      )}
    </div>
  );
}

export function StartDialog({
  mine,
  onClose,
  onStart,
}: {
  /** Titles of what was written in the demo, which can come along. */
  mine: string[];
  onClose: () => void;
  onStart: (keep: boolean) => Promise<void>;
}) {
  const [keep, setKeep] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  return (
    <Dialog onClose={onClose} label="Start using Stet" id="startDlg">
      <div className="exp-h">
        <h1>Start using Stet?</h1>
        <IconButton icon="x" label="Close" onClick={onClose} />
      </div>
      <div className="setb">
        <p>
          The demo goes away for good, and you begin with an empty studio of your own. From then on, everything you write is
          saved.
        </p>
        {mine.length > 0 && (
          <label className="bring">
            <input id="bring" type="checkbox" checked={keep} onChange={(e) => setKeep(e.target.checked)} />
            <span>
              Bring what I wrote here
              <small>
                {mine.slice(0, 3).join(", ")}
                {mine.length > 3 && ` and ${mine.length - 3} more`}
              </small>
            </span>
          </label>
        )}
        {error && (
          <p className="bad" role="alert">
            {error}
          </p>
        )}
      </div>
      <div className="exp-f">
        <span />
        <span className="exp-b">
          <button className="pill line" onClick={onClose}>
            Keep exploring
          </button>
          <button
            className="pill primary"
            data-first
            disabled={busy}
            onClick={() => {
              setBusy(true);
              setError("");
              onStart(keep && mine.length > 0).catch((e: unknown) => {
                setError(reason(e));
                setBusy(false);
              });
            }}
          >
            {busy ? "Starting" : "Start using Stet"}
          </button>
        </span>
      </div>
    </Dialog>
  );
}

export const readyText = (brought: number): string =>
  brought
    ? `Your studio is ready, with ${brought === 1 ? "the piece" : `the ${brought} pieces`} you wrote.`
    : "Your studio is ready";
