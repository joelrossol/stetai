"use client";

import { useEffect, useState } from "react";
import { EDIT_STRENGTHS, PIECE_TYPES, STANDARDS, type PieceType } from "@/lib/catalog";
import { toHtml, toMarkdown } from "@/lib/doc/export";
import type { TokenInfo } from "@/lib/server/tokens";
import type { Piece, Settings } from "@/lib/types";
import { api } from "./api";
import { DocIcon } from "./icons";
import { CONNECTOR_PROMPT } from "./jobs";
import { go, parseRoute } from "./router";
import { fail, say, useStore } from "./store";
import { copyText, Dialog, IconButton, Seg, when } from "./ui";

export function NewPiece() {
  const { set, createPiece } = useStore.getState();
  const filters = useStore((s) => s.filters);
  const close = () => set({ dialog: null });
  return (
    <Dialog onClose={close} label="New piece" id="newDlg">
      <div className="exp-h">
        <h1>What are you writing?</h1>
        <IconButton icon="x" label="Close" onClick={close} />
      </div>
      <div className="types">
        {(Object.keys(PIECE_TYPES) as PieceType[]).map((k, i) => (
          <button
            key={k}
            data-first={i === 0 || undefined}
            onClick={async () => {
              try {
                const inPieces = parseRoute(window.location.pathname).view === "pieces";
                const p = await createPiece({
                  type: k,
                  folderId: (inPieces && filters.folder) || null,
                  labels: inPieces && filters.label ? [filters.label] : [],
                });
                close();
                go(`/pieces/${p.id}`);
              } catch (e) {
                fail(e);
              }
            }}
          >
            <DocIcon type={k} />
            <b>{PIECE_TYPES[k].name}</b>
            <small>{PIECE_TYPES[k].note}</small>
          </button>
        ))}
      </div>
      <p className="muted dlg-note">You can change the type later. It sets the page layout and which reviews matter most.</p>
    </Dialog>
  );
}

type Format = "md" | "html" | "email";
const FORMATS: Record<Format, string> = {
  md: "Headings, quotes, images and footnotes carry over",
  html: "Semantic tags for your blog",
  email: "Inline styles that hold up in email",
};

export function ExportDialog({ piece, onClose }: { piece: Piece; onClose: () => void }) {
  const [f, setF] = useState<Format>("md");
  // Pictures need a full address to work outside Stet, and a signed-in one won't load for readers, so they get plain names.
  const names = new Map<string, string>();
  const image = (src: string) => {
    if (!src.startsWith("/api/files/")) return src;
    if (!names.has(src)) names.set(src, `images/figure-${names.size + 1}.jpg`);
    return names.get(src)!;
  };
  const text = f === "md" ? toMarkdown(piece, { image }) : toHtml(piece, { email: f === "email", image });
  const save = () => {
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([text], { type: f === "md" ? "text/markdown" : "text/html" }));
    a.download = `${(piece.title || "untitled").toLowerCase().replace(/[^\p{L}\p{N}]+/gu, "-")}.${f === "md" ? "md" : "html"}`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  };
  return (
    <Dialog onClose={onClose} label="Export" id="exp">
      <div className="exp-h">
        <h1>Export</h1>
        <IconButton icon="x" label="Close" onClick={onClose} />
      </div>
      <div className="exp-t">
        <Seg
          label="Format"
          value={f}
          onChange={setF}
          options={[
            ["md", "Markdown"],
            ["html", "HTML"],
            ["email", "Newsletter"],
          ]}
        />
        <span className="muted">{FORMATS[f]}</span>
      </div>
      <pre tabIndex={0}>{text}</pre>
      <div className="exp-f">
        <span>{names.size > 0 ? "Pictures are named here and included in Download everything" : ""}</span>
        <span className="exp-b">
          <button className="pill line" onClick={save}>
            Save file
          </button>
          <button
            className="pill primary"
            autoFocus
            onClick={async () => say((await copyText(text)) ? "Copied" : "Couldn’t copy. Select the text instead.")}
          >
            Copy
          </button>
        </span>
      </div>
    </Dialog>
  );
}

function applyTheme(t: string) {
  try {
    if (t === "system") localStorage.removeItem("stet-theme");
    else localStorage.setItem("stet-theme", t);
  } catch {
    // The choice will last until the page closes.
  }
  if (t === "system") delete document.documentElement.dataset.theme;
  else document.documentElement.dataset.theme = t;
}

function General() {
  const s = useStore((x) => x.boot!.settings);
  const { patchBoot } = useStore.getState();
  const [theme, setTheme] = useState(() => document.documentElement.dataset.theme ?? "system");
  const [rule, setRule] = useState("");
  const save = async (p: Partial<Settings>) => {
    patchBoot({ settings: { ...s, ...p } });
    await api("/api/settings", { method: "PATCH", body: p }).catch(fail);
  };
  return (
    <div className="setb">
      <div>
        <h3>Appearance</h3>
        <Seg
          label="Appearance"
          value={theme}
          onChange={(t) => {
            setTheme(t);
            applyTheme(t);
          }}
          options={[
            ["system", "System"],
            ["light", "Light"],
            ["dark", "Dark"],
          ]}
        />
      </div>
      <div>
        <h3>Byline</h3>
        <input
          className="field"
          defaultValue={s.byline}
          placeholder="Your name as it appears on pieces"
          aria-label="Byline"
          onBlur={(e) => e.target.value !== s.byline && void save({ byline: e.target.value.trim() })}
        />
      </div>
      <div>
        <h3>Who you write for</h3>
        <textarea
          className="field"
          rows={2}
          defaultValue={s.reader}
          placeholder="For example: curious people who watch a lot of television but never read reviews"
          aria-label="Who you write for"
          onBlur={(e) => e.target.value !== s.reader && void save({ reader: e.target.value.trim() })}
        />
      </div>
      <div className="two">
        <div>
          <h3>Standard</h3>
          <select
            className="field"
            value={s.standard}
            aria-label="Standard"
            onChange={(e) => void save({ standard: e.target.value as Settings["standard"] })}
          >
            {STANDARDS.map((x) => (
              <option key={x}>{x}</option>
            ))}
          </select>
        </div>
        <div>
          <h3>How heavily to edit</h3>
          <Seg
            label="How heavily to edit"
            value={s.strength}
            onChange={(strength) => void save({ strength })}
            options={EDIT_STRENGTHS.map((x) => [x, x])}
          />
        </div>
      </div>
      <div>
        <h3>House style</h3>
        <p className="muted">
          Reviews follow these. Stet offers to add to the list when you keep rejecting the same kind of edit.
        </p>
        <ul className="house">
          {s.house.map((h) => (
            <li key={h}>
              {h}
              <IconButton icon="x" label={`Remove ${h}`} onClick={() => void save({ house: s.house.filter((x) => x !== h) })} />
            </li>
          ))}
        </ul>
        <form
          className="inline"
          onSubmit={(e) => {
            e.preventDefault();
            const v = rule.trim();
            if (v && !s.house.includes(v)) void save({ house: [...s.house, v] });
            setRule("");
          }}
        >
          <input
            className="field"
            value={rule}
            onChange={(e) => setRule(e.target.value)}
            placeholder="Add a rule, such as: Keep my long sentences"
            aria-label="Add a rule"
          />
          <button className="pill line">Add</button>
        </form>
      </div>
    </div>
  );
}

const SCOPE_NAMES = { claude: "Claude connector", bridge: "Bridge", capture: "Browser extension" } as const;

function Code({ text }: { text: string }) {
  return (
    <button
      className="code"
      title="Copy"
      onClick={async () => say((await copyText(text)) ? "Copied" : "Couldn’t copy. Select it instead.")}
    >
      {text}
    </button>
  );
}

function Connections() {
  const claude = useStore((s) => s.boot!.claude);
  const { patchBoot } = useStore.getState();
  const [tokens, setTokens] = useState<TokenInfo[] | null>(null);
  const [made, setMade] = useState<{ scope: TokenInfo["scope"]; token: string } | null>(null);
  const origin = window.location.origin;
  const local = /^(localhost|127\.0\.0\.1)$/.test(window.location.hostname);
  useEffect(() => {
    api<TokenInfo[]>("/api/tokens").then(setTokens).catch(fail);
    api<{ claude: typeof claude }>("/api/jobs")
      .then((r) => patchBoot({ claude: r.claude }))
      .catch(() => null);
  }, [patchBoot]);
  const make = async (scope: TokenInfo["scope"]) => {
    try {
      const { token } = await api<{ token: string }>("/api/tokens", { body: { name: SCOPE_NAMES[scope], scope } });
      setMade({ scope, token });
      setTokens(await api<TokenInfo[]>("/api/tokens"));
    } catch (e) {
      fail(e);
    }
  };
  const fresh = (scope: TokenInfo["scope"]) => made?.scope === scope && made.token;
  const bridgeOn = claude.mode === "bridge";
  return (
    <div className="setb">
      <p className="now">
        Right now, reviews run{" "}
        {bridgeOn ? (
          <b>on your computer, with your Claude plan</b>
        ) : claude.mode === "api" ? (
          <b>with your API key</b>
        ) : (
          <b>when you ask Claude to do them</b>
        )}
        .
      </p>
      <div className="conn">
        <h3>
          <i className={bridgeOn ? "on" : ""} /> Claude Code on your computer
        </h3>
        <p className="muted">
          A small program runs on this computer and does reviews with the Claude plan you’re signed in to. Press Review here and
          the results appear here. {claude.bridgeSeen && !bridgeOn && `Last seen ${when(claude.bridgeSeen).toLowerCase()}.`}
        </p>
        {fresh("bridge") ? (
          <>
            <p className="muted">1. In a terminal, in the Stet folder, run this:</p>
            <Code text="npm run bridge:setup" />
            <p className="muted">2. Click this to copy it, and paste it when it asks. It won’t be shown again.</p>
            <Code text={`STET_URL=${origin}\nSTET_TOKEN=${fresh("bridge")}`} />
            <p className="muted">Leave it running while you write. Next time, npm run bridge is enough.</p>
          </>
        ) : (
          <button className="pill line" onClick={() => void make("bridge")}>
            Make a bridge token
          </button>
        )}
      </div>
      <div className="conn">
        <h3>
          <i className={tokens?.some((t) => t.kind === "refresh") ? "on" : ""} /> The Claude app
        </h3>
        <p className="muted">
          In Claude, open Customize, then Connectors, and add a custom connector with the address below. Claude will send you here
          to sign in and approve it. After that, say “{CONNECTOR_PROMPT}”
        </p>
        <Code text={`${origin}/api/mcp`} />
        {local && (
          <p className="muted">
            The Claude app can’t reach this computer’s address. Use the address of your deployed copy. Claude Code on this
            computer can use a token instead:
          </p>
        )}
        {fresh("claude") ? (
          <Code
            text={`claude mcp add --transport http stet ${origin}/api/mcp --header "Authorization: Bearer ${fresh("claude")}"`}
          />
        ) : (
          <button className="pill line" onClick={() => void make("claude")}>
            Make a token for Claude Code
          </button>
        )}
      </div>
      <div className="conn">
        <h3>
          <i className={claude.apiKey ? "on" : ""} /> API key
        </h3>
        <p className="muted">
          {claude.apiKey
            ? `Set. Uses ${claude.model} and is billed to your Claude Console account.`
            : "Set ANTHROPIC_API_KEY in your Vercel project to run reviews without your computer. It’s billed separately from a Claude plan."}
        </p>
      </div>
      <div className="conn">
        <h3>
          <i className={tokens?.some((t) => t.scope === "capture") ? "on" : ""} /> Browser extension
        </h3>
        <p className="muted">Load the extension folder in Chrome, then paste this address and a token into its options.</p>
        <Code text={origin} />
        {fresh("capture") ? (
          <Code text={String(fresh("capture"))} />
        ) : (
          <button className="pill line" onClick={() => void make("capture")}>
            Make an extension token
          </button>
        )}
      </div>
      {tokens && tokens.length > 0 && (
        <div>
          <h3>Connected</h3>
          <ul className="house">
            {tokens.map((t) => (
              <li key={t.id}>
                <span>
                  {t.kind === "refresh" ? t.name : SCOPE_NAMES[t.scope]}
                  <small>
                    Added {when(t.createdAt).toLowerCase()}
                    {t.lastUsedAt ? `, last used ${when(t.lastUsedAt).toLowerCase()}` : ", never used"}
                  </small>
                </span>
                <button
                  className="txt"
                  onClick={async () => {
                    await api(`/api/tokens/${t.id}`, { method: "DELETE" }).catch(fail);
                    setTokens(tokens.filter((x) => x.id !== t.id));
                    if (made?.scope === t.scope) setMade(null);
                  }}
                >
                  Disconnect
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}

function Data() {
  const boot = useStore((s) => s.boot)!;
  const { load, set } = useStore.getState();
  const [busy, setBusy] = useState(false);
  const clear = async () => {
    setBusy(true);
    try {
      const { trashed } = await api<{ trashed: number }>("/api/seed", { method: "DELETE" });
      set({ dialog: null });
      go("/");
      await load();
      say(trashed ? `Removed. ${trashed} you changed ${trashed === 1 ? "is" : "are"} in the Trash.` : "Samples removed");
    } catch (e) {
      fail(e);
      setBusy(false);
    }
  };
  return (
    <div className="setb">
      <div>
        <h3>Saving</h3>
        <p className="muted">
          Pieces save as you type. A version is kept before every review and whenever you press ⌘S. If your connection drops,
          changes wait in this browser and are sent when it returns.
        </p>
      </div>
      <div>
        <h3>Backup</h3>
        <p className="muted">
          {boot.pieces.length} pieces and {boot.saved.length} saved items, as Markdown files, pictures and a list you can read
          without Stet.
        </p>
        <a className="pill line" href="/api/export" download>
          Download everything
        </a>
      </div>
      {boot.samples && (
        <div>
          <h3>Sample studio</h3>
          <p className="muted">
            Removes the sample pieces, saved items, folders and research. Samples you’ve changed go to the Trash. Nothing you made
            yourself is touched.
          </p>
          <button className="pill line" disabled={busy} onClick={() => void clear()}>
            {busy ? "Removing" : "Remove samples"}
          </button>
        </div>
      )}
    </div>
  );
}

export function SettingsDialog() {
  const tab = useStore((s) => s.settingsTab);
  const { set } = useStore.getState();
  const close = () => set({ dialog: null });
  return (
    <Dialog onClose={close} label="Settings" id="setDlg">
      <div className="exp-h">
        <h1>Settings</h1>
        <IconButton icon="x" label="Close" onClick={close} />
      </div>
      <div className="settabs">
        <Seg
          label="Settings"
          value={tab}
          onChange={(settingsTab) => set({ settingsTab })}
          options={[
            ["general", "Writing"],
            ["claude", "Connections"],
            ["data", "Saving and backup"],
          ]}
        />
      </div>
      {tab === "claude" ? <Connections /> : tab === "data" ? <Data /> : <General />}
    </Dialog>
  );
}
