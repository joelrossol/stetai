"use client";

import { useCallback, useEffect, useState } from "react";
import type { Piece, ResearchRun, ResearchSource, Saved } from "@/lib/types";
import { deepLink } from "@/lib/url";
import { api } from "./api";
import { DrawerButton, Frame } from "./frame";
import { Icon } from "./icons";
import { JobNotice } from "./jobs";
import { go } from "./router";
import { fail, say, useStore } from "./store";
import { Wait } from "./ui";

function AskForm({ start, big }: { start?: string; big?: boolean }) {
  const ask = useStore((s) => s.ask);
  const load = useStore((s) => s.load);
  const submit = async (form: HTMLFormElement) => {
    const question = (new FormData(form).get("q") as string).trim();
    if (question.length < 3) return;
    const job = await ask({ kind: "research", question });
    if (!job) return;
    await load();
    go(`/research/${job.id}`);
  };
  return (
    <form
      className="ask-big"
      onSubmit={(e) => {
        e.preventDefault();
        void submit(e.currentTarget);
      }}
    >
      <textarea
        name="q"
        rows={big ? 2 : 1}
        defaultValue={start}
        placeholder="What do you want to know?"
        aria-label="Research question"
        onKeyDown={(e) => {
          if (e.key === "Enter" && !e.shiftKey) {
            e.preventDefault();
            e.currentTarget.form!.requestSubmit();
          }
        }}
      />
      <div>
        <span className="muted">Articles, videos, posts and papers</span>
        <span className="sp1" />
        <button className="pill primary">Research</button>
      </div>
    </form>
  );
}

const GROUPS: [ResearchSource["stance"], string][] = [
  ["agrees", "Agrees"],
  ["disagrees", "Disagrees"],
  ["context", "Useful context"],
];

export function Research({ id }: { id: string | null }) {
  const boot = useStore((s) => s.boot)!;
  return (
    <Frame
      subLabel="Research"
      sub={
        <div className="sub-s">
          <button className="pill lime wide" onClick={() => go("/research")}>
            <Icon name="plus" />
            New research
          </button>
          {boot.research.length > 0 && <div className="sub-h">Past research</div>}
          {boot.research.map((r) => (
            <button key={r.id} className="nav" aria-current={r.id === id} onClick={() => go(`/research/${r.id}`)}>
              <span>{r.question}</span>
            </button>
          ))}
        </div>
      }
    >
      <div className="scroll">
        {id ? (
          <Run key={id} id={id} />
        ) : (
          <div className="rs-start">
            <DrawerButton label="Past research" />
            <h1>Research</h1>
            <p>
              Ask a question. Claude reads widely, shows where sources agree and disagree, and you keep what’s useful in Saved.
            </p>
            <AskForm big />
          </div>
        )}
      </div>
    </Frame>
  );
}

function Run({ id }: { id: string }) {
  const boot = useStore((s) => s.boot)!;
  const { takeSaved, createPiece, load } = useStore.getState();
  const [r, setR] = useState<ResearchRun | null>(null);
  const read = useCallback(() => api<ResearchRun>(`/api/research/${id}`).then(setR), [id]);
  useEffect(() => {
    read().catch((e) => {
      fail(e);
      go("/research", true);
    });
    const on = (e: Event) => (e as CustomEvent<{ kind: string }>).detail.kind === "research" && void read().catch(fail);
    window.addEventListener("stet-job", on);
    return () => window.removeEventListener("stet-job", on);
  }, [read]);

  if (!r)
    return (
      <div className="rs">
        <Wait text="Opening" />
      </div>
    );
  const job = boot.jobs.find((j) => j.id === r.jobId);
  const keep = async (s: ResearchSource, quiet = false) => {
    try {
      const { saved } = await api<{ saved: Saved }>("/api/saved", {
        body: {
          kind: s.kind,
          title: s.title,
          url: s.url,
          source: s.publisher,
          published: s.date,
          highlights: s.quote ? [{ text: s.quote }] : [],
        },
      });
      takeSaved(saved);
      if (!quiet) {
        await read();
        say("Saved to your library", "Open", () => go(`/saved/${saved.id}`));
      }
    } catch (e) {
      fail(e);
    }
  };
  const remove = async () => {
    await api(`/api/research/${r.id}`, { method: "DELETE" }).catch(fail);
    await load();
    go("/research", true);
  };
  const unsaved = r.sources.filter((s) => !s.savedId);

  return (
    <div className="rs">
      <DrawerButton label="Past research" />
      <AskForm start={r.question} />
      {job ? (
        <JobNotice job={job} />
      ) : r.status === "error" || r.status === "canceled" ? (
        <div className="none">
          <b>{r.status === "error" ? "That didn’t finish" : "Canceled"}</b>
          {r.error ?? "Ask again when you’re ready."}
          <p>
            <button className="quiet" onClick={() => void remove()}>
              Remove
            </button>
          </p>
        </div>
      ) : (
        <>
          <div className="brief">
            {r.brief.map((b, i) => (
              <p key={i}>
                {b.split(/(\[\d+\])/).map((t, k) => {
                  const n = t.match(/^\[(\d+)\]$/)?.[1];
                  return n && Number(n) <= r.sources.length ? (
                    <sup key={k}>
                      <a
                        className="txt"
                        href={`#source-${n}`}
                        onClick={(e) => (
                          e.preventDefault(),
                          document.getElementById(`source-${n}`)?.scrollIntoView({ block: "center", behavior: "smooth" })
                        )}
                      >
                        {n}
                      </a>
                    </sup>
                  ) : (
                    t
                  );
                })}
              </p>
            ))}
            <p className="muted small">Claude found and quoted these. Open a source before you rely on it.</p>
          </div>
          <div className="h3 rs-h">
            Sources
            <span>
              {unsaved.length > 0 ? (
                <button
                  className="txt"
                  onClick={async () => {
                    for (const s of unsaved) await keep(s, true);
                    await read();
                    say(`Saved ${unsaved.length} sources`, "Open Saved", () => go("/saved"));
                  }}
                >
                  Save all
                </button>
              ) : (
                <span className="muted">All saved</span>
              )}
              <button
                className="pill line"
                onClick={async () => {
                  try {
                    const p: Piece = await createPiece({
                      type: "criticism",
                      title: r.question,
                      doc: {
                        type: "doc",
                        content: [
                          ...r.sources.slice(0, 2).map((s) => ({
                            type: "sourceQuote",
                            attrs: { source: s.publisher, title: s.title, url: s.url },
                            content: [{ type: "text", text: s.quote || s.title }],
                          })),
                          { type: "paragraph" },
                        ],
                      },
                    });
                    go(`/pieces/${p.id}`);
                  } catch (e) {
                    fail(e);
                  }
                }}
              >
                <Icon name="plus" />
                Start a piece
              </button>
            </span>
          </div>
          {GROUPS.map(([stance, name]) => {
            const list = r.sources.map((s, i) => ({ s, i })).filter((x) => x.s.stance === stance);
            return (
              list.length > 0 && (
                <div className="rs-g" key={stance}>
                  <h3>{name}</h3>
                  {list.map(({ s, i }) => (
                    <div className="rr" key={i} id={`source-${i + 1}`}>
                      <span className="mono muted">{i + 1}</span>
                      <div>
                        <h4>
                          <a href={deepLink(s.url, s.quote)} target="_blank" rel="noopener noreferrer">
                            {s.title}
                          </a>
                        </h4>
                        <p className="muted">
                          {s.publisher} · {s.kind}
                          {s.date && ` · ${s.date}`}
                        </p>
                        {s.quote && <blockquote>“{s.quote}”</blockquote>}
                      </div>
                      {s.savedId ? (
                        <button className="pill line on" onClick={() => go(`/saved/${s.savedId}`)}>
                          <Icon name="check" />
                          Saved
                        </button>
                      ) : (
                        <button className="pill line" onClick={() => void keep(s)}>
                          <Icon name="save" />
                          Save
                        </button>
                      )}
                    </div>
                  ))}
                </div>
              )
            );
          })}
          <p className="rs-end">
            <button className="quiet" onClick={() => void remove()}>
              Remove this research
            </button>
          </p>
        </>
      )}
    </div>
  );
}
