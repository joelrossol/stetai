"use client";

import { useEffect, useState } from "react";
import type { TokenInfo } from "@/lib/server/tokens";
import { api } from "./api";
import { CONNECTOR_PROMPT } from "./jobs";
import { fail, say, useStore } from "./store";
import { copyText, when } from "./ui";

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

export function Connections() {
  const demo = useStore((s) => s.boot!.demo);
  return demo ? (
    <div className="setb">
      <p className="now">
        You’re exploring a demo, so <b>there’s nothing to connect yet</b>.
      </p>
      <p className="muted">
        Once you start using Stet, this is where you connect Claude, through Claude Code on your computer, the Claude app or an
        API key. It’s also where you connect the browser extension.
      </p>
    </div>
  ) : (
    <Manage />
  );
}

function Manage() {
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
