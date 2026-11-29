#!/usr/bin/env node
/**
 * The bridge runs on your own computer. It asks your copy of Stet for waiting requests, has Claude Code do each one
 * with the Claude plan you're signed in to, and hands the result back.
 *
 * It works like this on purpose:
 *   - Claude gets only the text of the request. It runs in an empty folder, with no access to your files or commands.
 *     Research may search and read the web. Reviews may not.
 *   - Your own settings, hooks, plugins and connectors are left out.
 *   - ANTHROPIC_API_KEY is hidden from it, so it uses your plan and never bills a key by surprise.
 */
import { spawn, spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { ENV_FILE, saveEnv, typed } from "../scripts/env-file.mjs";

if (existsSync(ENV_FILE)) process.loadEnvFile(ENV_FILE);

const findUrl = (s) => s.match(/https?:\/\/[^\s"']+/)?.[0];
const findToken = (s) => s.match(/\bstet_[\w-]{40,}/)?.[0];

// The first time, or with --setup, it asks for what Settings > Connections shows and remembers it.
const again = process.argv.includes("--setup");
if (again || !process.env.STET_URL || !process.env.STET_TOKEN) {
  if (!process.stdin.isTTY) {
    console.error('The bridge isn\'t set up yet. Run "npm run bridge" in a terminal once.');
    process.exit(1);
  }
  console.log("In Stet, open Settings > Connections and choose Make a bridge token. Click what it shows to copy it.");
  const s = await typed("Paste it here and press Return (it won't show): ", (x) => {
    const ok = findUrl(x) && findToken(x);
    if (!ok)
      process.stdout.write(
        findToken(x)
          ? "\nGot the token. Now paste Stet's address: "
          : findUrl(x)
            ? "\nGot the address. Now paste the token: "
            : "\nThat doesn't look like a bridge token. Try again: ",
      );
    return ok;
  });
  process.env.STET_URL = findUrl(s);
  process.env.STET_TOKEN = findToken(s);
  saveEnv({ STET_URL: process.env.STET_URL, STET_TOKEN: process.env.STET_TOKEN });
  console.log("Saved in .env.local. You won't be asked again.\n");
}

const URL_BASE = process.env.STET_URL.replace(/\/+$/, "");
const TOKEN = process.env.STET_TOKEN;
const CLAUDE = process.env.STET_CLAUDE_PATH || "claude";
const MODEL = process.env.STET_BRIDGE_MODEL ?? "";
const TIMEOUT_MS = 10 * 60_000;

const local = /^http:\/\/(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/.test(URL_BASE);
if (!URL_BASE.startsWith("https://") && !local) {
  console.error("STET_URL must start with https:// unless it's on this computer, so your token isn't sent in the clear.");
  process.exit(1);
}

const log = (...a) => console.log(new Date().toLocaleTimeString(), ...a);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function call(route, body) {
  const res = await fetch(`${URL_BASE}${route}`, {
    method: "POST",
    headers: { Authorization: `Bearer ${TOKEN}`, "Content-Type": "application/json" },
    body: JSON.stringify(body ?? {}),
    signal: AbortSignal.timeout(60_000),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw Object.assign(new Error(data.error ?? `Stet answered ${res.status}`), { status: res.status });
  return data;
}

/** Only what Claude Code needs to start. Nothing that would change who pays or how it behaves. */
function childEnv() {
  const env = { ...process.env };
  for (const k of Object.keys(env))
    if (/^(ANTHROPIC_|CLAUDECODE$|CLAUDE_CODE_|STET_|AUTH_|TURSO_|DATABASE_)/.test(k)) delete env[k];
  return env;
}

let child = null;

function runClaude(task) {
  const dir = mkdtempSync(path.join(tmpdir(), "stet-"));
  const tools = task.web ? "WebSearch,WebFetch" : "";
  const args = [
    "-p",
    "--output-format",
    "json",
    "--json-schema",
    JSON.stringify(task.schema),
    "--system-prompt",
    task.system,
    "--tools",
    tools,
    ...(task.web ? ["--allowedTools", "WebSearch", "WebFetch"] : []),
    "--restricted",
    "--strict-mcp-config",
    "--setting-sources",
    "",
    "--no-session-persistence",
    "--permission-prompts",
    "none",
    ...(MODEL ? ["--model", MODEL] : []),
  ];
  return new Promise((resolve, reject) => {
    child = spawn(CLAUDE, args, { cwd: dir, env: childEnv(), stdio: ["pipe", "pipe", "pipe"] });
    let out = "";
    let err = "";
    const timer = setTimeout(() => child.kill("SIGTERM"), TIMEOUT_MS);
    child.stdout.on("data", (d) => (out += d));
    child.stderr.on("data", (d) => (err += d));
    child.on("error", (e) =>
      reject(
        e.code === "ENOENT"
          ? new Error("Claude Code isn't installed, or isn't where the bridge looked. Set STET_CLAUDE_PATH.")
          : e,
      ),
    );
    child.on("close", (code, signal) => {
      clearTimeout(timer);
      child = null;
      rmSync(dir, { recursive: true, force: true });
      if (signal) return reject(new Error("Claude took too long, or the bridge was stopped."));
      let reply;
      try {
        reply = JSON.parse(out);
      } catch {
        return reject(new Error((err || out || `Claude Code stopped (${code}).`).trim().slice(0, 300)));
      }
      if (reply.is_error) return reject(new Error(String(reply.result ?? "Claude couldn't finish.").slice(0, 300)));
      if (reply.structured_output) return resolve(reply.structured_output);
      try {
        const s = String(reply.result ?? "");
        resolve(JSON.parse(s.slice(s.indexOf("{"), s.lastIndexOf("}") + 1)));
      } catch {
        reject(new Error("Claude's answer wasn't in the expected form."));
      }
    });
    child.stdin.end(task.user);
  });
}

async function work({ job, task }) {
  log(`Working on ${job.kind}`);
  const beat = setInterval(
    () =>
      call(`/api/bridge/${job.id}`, { alive: true })
        .then((r) => r.status !== "running" && child?.kill("SIGTERM"))
        .catch(() => null),
    25_000,
  );
  try {
    const result = await runClaude(task);
    await call(`/api/bridge/${job.id}`, { result });
    log(`Finished ${job.kind}`);
  } catch (e) {
    log(`Couldn't finish ${job.kind}: ${e.message}`);
    await call(`/api/bridge/${job.id}`, { error: e.message }).catch(() => null);
  } finally {
    clearInterval(beat);
  }
}

let stopping = false;
for (const s of ["SIGINT", "SIGTERM"])
  process.on(s, () => {
    if (stopping) process.exit(1);
    stopping = true;
    child?.kill("SIGTERM");
    log("Stopping");
    setTimeout(() => process.exit(0), 1500);
  });

if (spawnSync(CLAUDE, ["--version"], { env: childEnv() }).error) {
  console.error(
    "Claude Code isn't installed, or isn't where the bridge looked. See https://code.claude.com/docs, or set STET_CLAUDE_PATH.",
  );
  process.exit(1);
}
log(`Bridge running for ${URL_BASE}. Press Control-C to stop.`);
let lastWork = Date.now();
let quiet = false;
while (!stopping) {
  try {
    const next = await call("/api/bridge/next");
    if (quiet) log("Connected again");
    quiet = false;
    if (next.job) {
      await work(next);
      lastWork = Date.now();
      continue;
    }
  } catch (e) {
    if (e.status === 401) {
      console.error("Stet didn't accept the token. Make a new one in Settings > Connections, then run: npm run bridge:setup");
      process.exit(1);
    }
    if (!quiet) log(`Can't reach Stet: ${e.message}. Still trying.`);
    quiet = true;
  }
  // Checks often while you're working, and less often once things have been quiet for a while.
  await sleep(Date.now() - lastWork < 15 * 60_000 ? 5_000 : 30_000);
}
