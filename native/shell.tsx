import { useCallback, useEffect, useRef, useState } from "react";
import { DocIcon, Icon } from "@/components/icons";
import { Studio as Screens } from "@/components/studio";
import { say, useStore } from "@/components/store";
import { Dialog, IconButton } from "@/components/ui";
import { bring, demoStudio, ownPieces } from "./backend/demo";
import { Claude } from "./backend/claude";
import { Jobs } from "./backend/jobs";
import { ClaudeStore } from "./backend/store";
import { Studio } from "./backend/studio";
import { setBackend } from "./current";
import { forgetHost, host } from "./host";
import { home } from "./router";

/**
 * Decides what opens.
 *   - Someone who has started opens their own studio, always. The demo can't be reached again.
 *   - The owner, before that, is asked whether to look around or start.
 *   - Anyone else this is shared with can look around the demo. They never see the owner's writing.
 */
type State =
  | { at: "opening" }
  | { at: "welcome" }
  | { at: "demo"; owner: boolean; sampleIds: Set<string>; studio: Studio }
  | { at: "live" }
  | { at: "unreachable"; why: string }
  | { at: "unsure" };

const STARTED = "stet-started";
const flag = (set?: boolean): boolean => {
  try {
    if (set) localStorage.setItem(STARTED, "1");
    return localStorage.getItem(STARTED) === "1";
  } catch {
    return false;
  }
};
const limit = <T,>(p: Promise<T>, ms: number): Promise<T> =>
  Promise.race([p, new Promise<T>((_, no) => setTimeout(() => no(new Error("It’s taking too long to answer.")), ms))]);

async function show(studio: Studio): Promise<void> {
  const { sample, desktop } = await host();
  const claude = new Claude(sample, desktop);
  // Nothing from one studio may show in another.
  useStore.setState({
    boot: null,
    bootError: null,
    full: {},
    saving: {},
    conflict: {},
    reviews: {},
    toast: null,
    dialog: null,
    filters: {},
  });
  setBackend({ studio, claude, jobs: new Jobs(studio, claude) });
  home();
  await useStore.getState().load();
}

async function openLive(): Promise<void> {
  const { db } = await host();
  const studio = new Studio(new ClaudeStore(db!), false);
  await limit(studio.load(), 25_000);
  flag(true);
  await show(studio);
  addEventListener("pagehide", () => void studio.settle());
}

export function Shell() {
  const [state, setState] = useState<State>({ at: "opening" });
  const [asking, setAsking] = useState(false);

  const openDemo = useCallback(async (owner: boolean) => {
    const { studio, ids } = await demoStudio();
    await show(studio);
    setState({ at: "demo", owner, sampleIds: ids, studio });
  }, []);

  const open = useCallback(async () => {
    setState({ at: "opening" });
    forgetHost();
    const { db, user } = await host();
    const owner = user ? await user.isOwner().catch(() => null) : null;
    try {
      // Only the owner can read this, so finding it settles the matter even if Claude can't say who's here.
      const read = () => limit(new ClaudeStore(db!).get("studio/main"), 20_000);
      let started = db ? await read() : null;
      if (db && !started && flag()) {
        // This window remembers starting, so an empty answer is more likely a fault than the truth. Ask once more.
        await new Promise((r) => setTimeout(r, 1500));
        started = await read();
      }
      if (started) {
        await openLive();
        return setState({ at: "live" });
      }
      // Someone who has started never falls back to the demo, even when storage can't be reached.
      if (flag() || (owner && !db))
        return setState({ at: "unreachable", why: "Claude’s storage isn’t answering in this window." });
      if (owner) return setState({ at: "welcome" });
      if (owner === false) return await openDemo(false);
      setState({ at: "unsure" });
    } catch (e) {
      setState({ at: "unreachable", why: e instanceof Error ? e.message : "Something went wrong." });
    }
  }, [openDemo]);

  const brought = useRef(0);
  const opened = useRef(false);
  useEffect(() => {
    if (opened.current) return;
    opened.current = true;
    void open();
  }, [open]);

  const start = async (keep: boolean) => {
    const { db } = await host();
    const store = new ClaudeStore(db!);
    // What was written goes across first, so nothing is lost if this stops halfway.
    if (state.at === "demo" && keep && brought.current === 0) {
      const live = new Studio(store, false);
      await live.load();
      brought.current = await bring(state.studio, live, state.sampleIds);
    }
    await store.set("studio/main", { id: "main", startedAt: new Date().toISOString(), v: 1 });
    flag(true);
    await openLive();
    setAsking(false);
    setState({ at: "live" });
    const n = brought.current;
    say(n ? `Your studio is ready, with ${n === 1 ? "the piece" : `the ${n} pieces`} you wrote.` : "Your studio is ready");
  };

  if (state.at === "opening")
    return (
      <div className="boot">
        <div className="mark big">
          <span>
            Stet
            <i />
          </span>
        </div>
      </div>
    );
  if (state.at === "unreachable")
    return (
      <div className="boot">
        <div className="mark big">
          <span>
            Stet
            <i />
          </span>
        </div>
        <p>Your writing is safe, but Stet can’t reach it right now. {state.why}</p>
        <button className="pill line" onClick={() => void open()}>
          Try again
        </button>
      </div>
    );
  if (state.at === "unsure")
    return (
      <div className="boot">
        <div className="mark big">
          <span>
            Stet
            <i />
          </span>
        </div>
        <p>Claude can’t say whose copy of Stet this is. If it’s yours, try again and your writing will be here.</p>
        <div className="wacts">
          <button className="pill primary" onClick={() => void open()}>
            Try again
          </button>
          <button className="pill line" onClick={() => void openDemo(false)}>
            Look around a demo
          </button>
        </div>
      </div>
    );
  if (state.at === "welcome") return <Welcome onLook={() => void openDemo(true)} onStart={() => start(false)} />;
  return (
    <div className="shell" data-demo={state.at === "demo" || undefined}>
      {state.at === "demo" && (
        <div className="demobar" role="status">
          <span>
            <b>You’re exploring a demo.</b>{" "}
            {state.owner
              ? "Everything here is made up, and nothing you change is kept."
              : "Everything here is made up. This copy of Stet belongs to someone else, so nothing you change is kept."}
          </span>
          {state.owner && (
            <button className="pill lime sm" onClick={() => setAsking(true)}>
              Start using Stet
            </button>
          )}
        </div>
      )}
      <Screens />
      {asking && state.at === "demo" && (
        <StartDialog mine={ownPieces(state.studio, state.sampleIds)} onClose={() => setAsking(false)} onStart={start} />
      )}
    </div>
  );
}

function Welcome({ onLook, onStart }: { onLook: () => void; onStart: () => Promise<void> }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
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
        <button
          id="start"
          className="pill primary"
          disabled={busy}
          onClick={() => {
            setBusy(true);
            onStart().catch((e: unknown) => {
              setError(e instanceof Error ? e.message : "Couldn’t start. Try again.");
              setBusy(false);
            });
          }}
        >
          <Icon name="pen" />
          {busy ? "Starting" : "Start using Stet"}
        </button>
        <button id="look" className="pill line" disabled={busy} onClick={onLook}>
          Look around a demo
        </button>
      </div>
      <p className="muted small">{error || "The demo is made up and saves nothing. Once you start, you won’t see it again."}</p>
    </main>
  );
}

function StartDialog({
  mine,
  onClose,
  onStart,
}: {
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
        {error && <p className="bad">{error}</p>}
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
              onStart(keep && mine.length > 0).catch((e: unknown) => {
                setError(e instanceof Error ? e.message : "Couldn’t start. Try again.");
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
