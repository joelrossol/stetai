import { useCallback, useEffect, useRef, useState } from "react";
import { DemoBar, readyText, StartDialog, Welcome } from "@/components/demo";
import { Studio as Screens } from "@/components/studio";
import { say, useStore } from "@/components/store";
import { bring, demoStudio, ownPieces } from "@/lib/local/demo";
import { Jobs } from "@/lib/local/jobs";
import { Studio } from "@/lib/local/studio";
import { Claude } from "./claude";
import { ClaudeStore } from "./claude-store";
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
  useStore.getState().clear();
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

  const brought = useRef(new Set<string>());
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
    if (state.at === "demo" && keep) {
      await useStore.getState().settle();
      const live = new Studio(store, false);
      await live.load();
      await bring(state.studio, (p) => live.createPiece(p), state.sampleIds, brought.current);
    }
    await store.set("studio/main", { id: "main", startedAt: new Date().toISOString(), v: 1 });
    flag(true);
    await openLive();
    setAsking(false);
    setState({ at: "live" });
    say(readyText(brought.current.size));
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
  if (state.at === "welcome") return <Welcome onLook={() => openDemo(true)} onStart={() => start(false)} />;
  return (
    <div className="shell" data-demo={state.at === "demo" || undefined}>
      {state.at === "demo" && (
        <DemoBar
          text={
            state.owner
              ? "Everything here is made up, and nothing you change is kept."
              : "Everything here is made up. This copy of Stet belongs to someone else, so nothing you change is kept."
          }
          onStart={state.owner ? () => setAsking(true) : undefined}
        />
      )}
      <Screens />
      {asking && state.at === "demo" && (
        <StartDialog mine={ownPieces(state.studio, state.sampleIds)} onClose={() => setAsking(false)} onStart={start} />
      )}
    </div>
  );
}
