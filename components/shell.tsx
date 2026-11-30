"use client";

import { useEffect, useRef, useState } from "react";
import type { DocNode } from "@/lib/doc/model";
import type { Piece } from "@/lib/types";
import { server } from "./api";
import { DemoBar, readyText, StartDialog, Welcome } from "./demo";
import type { Demo } from "./demo-studio";
import { setLocal } from "./local";
import { keepPicture } from "./platform";
import { go, leaveDemo } from "./router";
import { say, useStore } from "./store";
import { Studio } from "./studio";

type Kept = Omit<Piece, "folderId" | "labels">;

/**
 * Decides what opens. Until you start, you're asked whether to look around or begin. Starting is remembered with your
 * writing, so the demo can't be reached again from any device.
 */
export function Shell() {
  const boot = useStore((s) => s.boot);
  const [demo, setDemo] = useState<Demo | null>(null);
  const [asking, setAsking] = useState(false);
  const brought = useRef(new Set<string>());

  useEffect(leaveDemo, []);

  const look = async () => {
    const { openDemo } = await import("./demo-studio");
    const d = await openDemo();
    setLocal(d);
    setDemo(d);
    useStore.getState().clear();
    go("/", true);
  };

  const start = async (keep: boolean) => {
    const { settle, clear, load } = useStore.getState();
    // What was written goes across first, so nothing is lost if this stops halfway.
    if (demo && keep) {
      await settle();
      await demo.bring(keepPiece, brought.current);
    }
    const { trashed } = await server<{ trashed: number }>("/api/start", { method: "POST" });
    setLocal(null);
    setDemo(null);
    setAsking(false);
    clear();
    go("/", true);
    await load();
    say(readyText(brought.current.size) + (trashed ? ` Samples you’d changed are in the Trash.` : ""));
  };

  if (boot && !boot.started && !demo)
    return (
      <Welcome
        onLook={look}
        onStart={() => start(false)}
        note={
          boot.samples
            ? "Starting takes out the samples you added earlier. Any you changed go to the Trash. After that, you won’t see the demo again."
            : undefined
        }
      />
    );
  return (
    <div className="shell" data-demo={demo ? true : undefined}>
      {demo && <DemoBar text="Everything here is made up, and nothing you change is kept." onStart={() => setAsking(true)} />}
      <Studio />
      {demo && asking && <StartDialog mine={demo.mine()} onClose={() => setAsking(false)} onStart={start} />}
    </div>
  );
}

/** Saves a piece written in the demo, and its pictures, to the real studio. */
async function keepPiece({ title, type, status, dek, kicker, work, issue, cover, due, publishedAt, doc }: Kept): Promise<void> {
  const moved = new Map<string, string>();
  const move = async (src: string) => {
    if (!src.startsWith("data:image/")) return src;
    if (!moved.has(src)) moved.set(src, await keepPicture(src));
    return moved.get(src)!;
  };
  const walk = async (n: DocNode): Promise<DocNode> => {
    const out = { ...n };
    if (typeof n.attrs?.src === "string") out.attrs = { ...n.attrs, src: await move(n.attrs.src) };
    if (n.content) {
      out.content = [];
      for (const c of n.content) out.content.push(await walk(c));
    }
    return out;
  };
  await server("/api/pieces", {
    body: {
      title,
      type,
      status,
      dek,
      kicker,
      work,
      issue,
      cover: cover && (await move(cover)),
      due,
      publishedAt,
      doc: await walk(doc),
    },
  });
}
