"use client";

import { useEffect } from "react";
import { DESKS, type Desk } from "@/lib/catalog";
import type { ClaudeStatus, Job } from "@/lib/types";
import { api } from "./api";
import { Icon } from "./icons";
import { go, here } from "./router";
import { say, useStore } from "./store";
import { copyText } from "./ui";

export const CONNECTOR_PROMPT = "Do my waiting Stet requests.";

export function jobName(j: Job): string {
  if (j.kind === "review") return `${DESKS[j.input.desk as Desk].name} review`;
  return {
    report: "full report",
    letter: "editor’s letter",
    alternative: "new version",
    sources: "source search",
    research: "research",
    review: "review",
  }[j.kind];
}

/** Watches requests that are under way and brings in their results when they finish. */
export function useJobWatcher(): void {
  const count = useStore((s) => s.boot?.jobs.length ?? 0);
  useEffect(() => {
    if (!count) return;
    let stop = false;
    const tick = async () => {
      try {
        const { jobs, claude } = await api<{ jobs: Job[]; claude: ClaudeStatus }>("/api/jobs");
        if (stop) return;
        const { boot, patchBoot, loadReviews } = useStore.getState();
        const gone = boot!.jobs.filter((j) => !jobs.some((x) => x.id === j.id));
        patchBoot({ jobs, claude });
        for (const g of gone) {
          const j = await api<Job>(`/api/jobs/${g.id}`);
          if (j.status === "error") say(j.error ?? "Claude couldn’t finish that.");
          if (j.status !== "done") continue;
          if (j.pieceId) await loadReviews(j.pieceId);
          const at = here();
          if (j.kind === "review" && !at.endsWith(`/review/${String(j.input.desk)}`))
            say(`The ${jobName(j)} is ready`, "Open", () => go(`/pieces/${j.pieceId}/review/${String(j.input.desk)}`));
          if (j.kind === "report" && !at.endsWith("/review/report"))
            say("The full report is ready", "Open", () => go(`/pieces/${j.pieceId}/review/report`));
          if (j.kind === "research" && !at.startsWith("/research/"))
            say("Your research is ready", "Open", () => go(`/research/${j.id}`));
          window.dispatchEvent(new CustomEvent("stet-job", { detail: j }));
        }
      } catch {
        // The next check will try again.
      }
    };
    const t = setInterval(() => void tick(), 3000);
    return () => {
      stop = true;
      clearInterval(t);
    };
  }, [count]);
}

/** Says what is happening with a request, and what the writer needs to do, if anything. */
export function JobNotice({ job, big }: { job: Job; big?: boolean }) {
  const cancel = useStore((s) => s.cancel);
  const byHand = job.runner === "connector" && job.status === "queued";
  const text = byHand
    ? "This is waiting for Claude"
    : job.status === "running"
      ? "Claude is reading"
      : job.runner === "app"
        ? "Claude is reading"
        : job.runner === "bridge"
          ? "Waiting for Claude on your computer"
          : "Starting";
  return (
    <div className={big ? "loading" : "jobnote"}>
      <p>{text}</p>
      {byHand ? (
        <>
          <span className="muted">Open Claude, where Stet is connected, and say:</span>
          <button
            className="pill line"
            onClick={async () => {
              if (await copyText(CONNECTOR_PROMPT)) say("Copied");
            }}
          >
            <Icon name="copy" />
            {CONNECTOR_PROMPT}
          </button>
          <a className="txt" href="https://claude.ai/new" target="_blank" rel="noopener noreferrer">
            Open Claude
          </a>
        </>
      ) : (
        <>
          <span className="muted">This can take a minute or two. You can keep working.</span>
          <div className="wait">
            <i />
            <i style={{ width: "80%" }} />
            <i style={{ width: "62%" }} />
          </div>
        </>
      )}
      <button className="quiet" onClick={() => void cancel(job.id)}>
        Cancel
      </button>
    </div>
  );
}
