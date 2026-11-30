import type { z } from "zod";
import type { Task } from "@/lib/claude/prompts";
import { OUT } from "@/lib/claude/schemas";
import type { Kind, Runner } from "@/lib/local/runner";
import type { Child, Desktop, Sample } from "./host";

/** Asks Claude for things. Most requests run on your own Claude plan, inside the app, with no key and no setup. */

const EXPLAIN: Record<string, string> = {
  not_granted: "Stet isn’t allowed to ask Claude. Close the app, open it again and choose Allow.",
  sampling_disabled: "Claude isn’t available to apps on this account.",
  rate_limited: "Claude is busy or your plan’s limit is reached. Try again in a little while.",
  session_expired: "Sign in to Claude again, then try once more.",
  prompt_too_large: "This piece is too long to review in one go.",
  refused: "Claude declined this request.",
  empty_completion: "Claude didn’t answer. Try again.",
  invalid_json: "Claude’s answer was cut short or in the wrong form. Try again.",
  cancelled: "That was stopped.",
};

/**
 * Answers come back as text, so small slips are put right before they're checked:
 * a missing empty field becomes empty, and a number written as a word becomes a number.
 */
export function tidy(kind: Kind, raw: unknown): unknown {
  if (kind !== "review" || typeof raw !== "object" || !raw) return raw;
  const r = raw as { summary?: unknown; findings?: unknown };
  const num = (v: unknown) => (typeof v === "string" && /^-?\d+$/.test(v.trim()) ? Number(v) : v);
  return {
    summary: typeof r.summary === "string" ? r.summary : "",
    findings: (Array.isArray(r.findings) ? r.findings : []).flatMap((f: Record<string, unknown>) => {
      if (typeof f !== "object" || !f) return [];
      const out = {
        quote: "",
        text: "",
        why: "",
        alternatives: [],
        scale: null,
        saved_id: null,
        joins_to: null,
        tone: "note",
        ...Object.fromEntries(Object.entries(f).filter(([, v]) => v !== undefined && v !== "null")),
      } as Record<string, unknown>;
      out.block = num(out.block);
      out.joins_to = num(out.joins_to) ?? null;
      if (!Array.isArray(out.alternatives)) out.alternatives = [];
      // One malformed suggestion shouldn't cost the rest.
      return OUT.review.shape.findings.element.safeParse(out).success ? [out] : [];
    }),
  };
}

/** Takes the complete suggestions out of an answer that stopped partway. */
export function salvage(text: string): unknown {
  const start = text.search(/"findings"\s*:\s*\[/);
  if (start < 0) return null;
  const summary = text.slice(0, start).match(/"summary"\s*:\s*("(?:[^"\\]|\\.)*")/)?.[1];
  const findings: unknown[] = [];
  let depth = 0;
  let from = -1;
  let quoted = false;
  for (let i = text.indexOf("[", start) + 1; i < text.length; i++) {
    const c = text[i];
    if (quoted) {
      if (c === "\\") i++;
      else if (c === '"') quoted = false;
      continue;
    }
    if (c === '"') quoted = true;
    else if (c === "{") {
      if (depth++ === 0) from = i;
    } else if (c === "}" && --depth === 0) {
      try {
        findings.push(JSON.parse(text.slice(from, i + 1)));
      } catch {
        // Skip it.
      }
    } else if (c === "]" && depth === 0) break;
  }
  return findings.length ? { summary: summary ? (JSON.parse(summary) as string) : "", findings } : null;
}

export class Claude implements Runner {
  constructor(
    private sample: Sample | null,
    private desktop: Desktop | null,
  ) {}

  get ready(): boolean {
    return this.sample !== null;
  }
  /** Looking things up on the web goes through Claude Code, which only the installed app can run. */
  get web(): boolean {
    return Boolean(this.desktop?.childProcess);
  }

  async ask<K extends Kind>(kind: K, task: Task, signal: AbortSignal, deep = false): Promise<z.infer<(typeof OUT)[K]>> {
    const raw = task.web ? await this.askCode(task, signal) : await this.askHere(kind, task, signal, deep);
    const parsed = OUT[kind].safeParse(tidy(kind, raw));
    if (!parsed.success) throw new Error("Claude’s answer wasn’t in the expected form. Try again.");
    return parsed.data as z.infer<(typeof OUT)[K]>;
  }

  private async askHere(kind: Kind, task: Task, signal: AbortSignal, deep: boolean): Promise<unknown> {
    if (!this.sample) throw new Error("Claude isn’t available in this window. Open Stet from the Claude app.");
    const prompt = [
      task.system,
      task.user,
      kind === "review" ? "Give at most 30 findings. If there are more, keep the most important." : "",
      `Reply with only one JSON object, and nothing before or after it. It must match this JSON schema, with every field present:\n${JSON.stringify(task.schema)}`,
    ]
      .filter(Boolean)
      .join("\n\n");
    try {
      return await this.sample.json(prompt, { cache: false, modelTier: deep ? "complex" : "default", signal });
    } catch (e) {
      const { code = "upstream_error", text } = e as { code?: string; text?: string };
      const saved = code === "invalid_json" && text ? salvage(text) : null;
      if (saved) return saved;
      throw new Error(EXPLAIN[code] ?? "Couldn’t reach Claude. Try again.");
    }
  }

  /**
   * Runs Claude Code on this computer, signed in as you. It gets only the request, in an empty folder, and may search
   * and read the web. It can't see your files or run commands, and your own settings and connectors are left out.
   */
  private askCode(task: Task, signal: AbortSignal): Promise<unknown> {
    if (!this.desktop?.childProcess)
      return Promise.reject(new Error("Searching the web works in the installed app on your Mac."));
    const args = [
      "-p",
      "--output-format",
      "json",
      "--json-schema",
      JSON.stringify(task.schema),
      "--system-prompt",
      task.system,
      "--tools",
      "WebSearch,WebFetch",
      "--allowedTools",
      "WebSearch",
      "WebFetch",
      "--restricted",
      "--strict-mcp-config",
      "--setting-sources",
      "",
      "--no-session-persistence",
      "--permission-prompts",
      "none",
    ];
    return this.run(args, task.user, signal).then(({ code, out, err }) => {
      if (code === 127) throw new Error("Claude Code isn’t installed on this Mac. Web research needs it.");
      let reply: { is_error?: boolean; result?: unknown; structured_output?: unknown };
      try {
        reply = JSON.parse(out) as typeof reply;
      } catch {
        throw new Error((err || "Claude Code stopped before it finished.").trim().slice(0, 240));
      }
      if (reply.is_error) throw new Error(String(reply.result ?? "Claude couldn’t finish.").slice(0, 240));
      if (reply.structured_output) return reply.structured_output;
      const s = String(reply.result ?? "");
      return JSON.parse(s.slice(s.indexOf("{"), s.lastIndexOf("}") + 1)) as unknown;
    });
  }

  private run(args: string[], input: string, signal: AbortSignal): Promise<{ code: number | null; out: string; err: string }> {
    // API keys are hidden, so this uses your plan and never bills a key by surprise.
    const script = [
      'export PATH="$HOME/.local/bin:$HOME/.claude/local:/opt/homebrew/bin:/usr/local/bin:$PATH"',
      "for v in ${(k)parameters[(R)*export*]}; do case $v in ANTHROPIC_*|CLAUDECODE|CLAUDE_CODE_*) unset $v;; esac; done",
      "command -v claude >/dev/null || exit 127",
      'd=$(mktemp -d) && cd "$d" || exit 1',
      'claude "$@"; c=$?',
      'cd / && rmdir "$d" 2>/dev/null',
      "exit $c",
    ].join("\n");
    return new Promise((resolve, reject) => {
      let child: Child;
      try {
        child = this.desktop!.childProcess!.spawn("/bin/zsh", ["-c", script, "stet", ...args]);
      } catch (e) {
        return reject(e as Error);
      }
      let out = "";
      let err = "";
      const stop = () => void child.kill().catch(() => null);
      const timer = setTimeout(stop, 10 * 60_000);
      signal.addEventListener("abort", stop, { once: true });
      child.stdout.on("data", (c) => (out += c));
      child.stderr.on("data", (c) => (err += c));
      child.on("error", (e) => {
        clearTimeout(timer);
        reject(
          new Error(
            /^EPERM/.test(e.message)
              ? "Searching the web needs the permission you declined. You can change that in Settings."
              : "Couldn’t start Claude Code.",
          ),
        );
      });
      child.on("close", (code, sig) => {
        clearTimeout(timer);
        if (signal.aborted) reject(new Error("That was stopped."));
        else if (sig) reject(new Error("Claude took too long."));
        else resolve({ code, out, err });
      });
      void child.stdin
        .write(input)
        .then(() => child.stdin.end())
        .catch(() => null);
    });
  }

  /** Reads a page you saved, for its title and text. Only when you've allowed the app to run programs. */
  async readPage(url: string, ask: boolean): Promise<string | null> {
    const d = this.desktop;
    if (!d?.childProcess) return null;
    if (!ask && (await d.permissions?.state("full-access").catch(() => "")) !== "granted") return null;
    return new Promise((resolve) => {
      const child = d.childProcess!.spawn("/usr/bin/curl", [
        "-sSL",
        "--max-time",
        "20",
        "--max-filesize",
        "4000000",
        "--proto",
        "=http,https",
        "--proto-redir",
        "=http,https",
        "-A",
        "Mozilla/5.0 (compatible; Stet/0.1; personal reading library)",
        "--",
        url,
      ]);
      let out = "";
      child.stdout.on("data", (c) => (out += c));
      child.on("error", () => resolve(null));
      child.on("close", (code) => resolve(code === 0 && /<html|<head|<body|<title/i.test(out) ? out : null));
    });
  }
}
