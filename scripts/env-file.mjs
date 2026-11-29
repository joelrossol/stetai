// Shared by the setup command and the bridge: asks for values without showing them, and keeps them in .env.local.
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";

const ROOT = path.join(import.meta.dirname, "..");
export const ENV_FILE = path.join(ROOT, ".env.local");

/** Reads what's typed or pasted without showing it. Keeps going after Return until `done` is happy with everything so far. */
export function typed(question, done = () => true) {
  return new Promise((resolve, reject) => {
    if (!process.stdin.isTTY) return reject(new Error("Run this in a terminal."));
    let s = "";
    const stop = () => {
      process.stdin.setRawMode(false);
      process.stdin.pause();
      process.stdin.off("data", on);
      process.stdout.write("\n");
    };
    const on = (chunk) => {
      // Some terminals wrap pasted text in markers. A line break inside a paste isn't someone pressing Return.
      const text = chunk.replace(/\u001b\[20[01]~/g, "");
      for (const [i, c] of [...text].entries()) {
        if (c === "\u0003") {
          stop();
          process.exit(1);
        }
        if (c === "\r" || c === "\n") {
          if (i === text.length - 1 && done(s)) {
            stop();
            return resolve(s);
          }
          s += "\n";
        } else if (c === "\u007f" || c === "\b") s = s.slice(0, -1);
        else s += c;
      }
    };
    process.stdin.setRawMode(true);
    process.stdin.resume();
    process.stdin.setEncoding("utf8");
    process.stdin.on("data", on);
    process.stdout.write(question);
  });
}

/** Adds or replaces values in .env.local, making the file if it isn't there. */
export function saveEnv(values) {
  let text = existsSync(ENV_FILE) ? readFileSync(ENV_FILE, "utf8") : readFileSync(path.join(ROOT, ".env.example"), "utf8");
  for (const [key, value] of Object.entries(values)) {
    const line = new RegExp(`^${key}=.*$`, "m");
    text = line.test(text) ? text.replace(line, () => `${key}=${value}`) : `${text.trimEnd()}\n${key}=${value}\n`;
  }
  writeFileSync(ENV_FILE, text, { mode: 0o600 });
}

export const savedEnv = (key) =>
  existsSync(ENV_FILE) ? (readFileSync(ENV_FILE, "utf8").match(new RegExp(`^${key}=(.*)$`, "m"))?.[1] ?? "") : "";
