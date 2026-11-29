"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { PIECE_TYPES } from "@/lib/catalog";
import type { Hit } from "@/lib/server/search";
import { api } from "./api";
import { Art, DocIcon, Icon } from "./icons";
import { go } from "./router";
import { useStore } from "./store";
import { when } from "./ui";

type Scope = "all" | "pieces" | "saved" | "research";
const SCOPES: [Scope, string][] = [
  ["all", "Everything"],
  ["pieces", "My pieces"],
  ["saved", "Saved"],
  ["research", "Deep research"],
];

interface Option {
  key: string;
  group: string;
  left: React.ReactNode;
  title: string;
  note?: string;
  right: string;
  run: () => void;
  cmd?: boolean;
}

const Marked = ({ text, q }: { text: string; q: string }) => {
  const i = q ? text.toLowerCase().indexOf(q) : -1;
  if (i < 0) return <>{text}</>;
  return (
    <>
      {text.slice(0, i)}
      <mark>{text.slice(i, i + q.length)}</mark>
      {text.slice(i + q.length)}
    </>
  );
};

export function Search() {
  const boot = useStore((s) => s.boot);
  const set = useStore((s) => s.set);
  const ask = useStore((s) => s.ask);
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState("");
  const [scope, setScope] = useState<Scope>("all");
  const [at, setAt] = useState(0);
  const [hits, setHits] = useState<Hit[]>([]);
  const wrap = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const list = useRef<HTMLDivElement>(null);
  const term = q.trim();
  const low = term.toLowerCase();

  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        input.current?.focus();
        input.current?.select();
      }
    };
    const away = (e: PointerEvent) => !wrap.current?.contains(e.target as Node) && setOpen(false);
    document.addEventListener("keydown", key);
    document.addEventListener("pointerdown", away);
    return () => {
      document.removeEventListener("keydown", key);
      document.removeEventListener("pointerdown", away);
    };
  }, []);

  useEffect(() => {
    if (low.length < 2 || scope === "research") return;
    let live = true;
    const t = setTimeout(() => {
      api<Hit[]>(`/api/search?q=${encodeURIComponent(low)}`)
        .then((r) => live && setHits(r))
        .catch(() => null);
    }, 160);
    return () => {
      live = false;
      clearTimeout(t);
    };
  }, [low, scope]);

  const options = useMemo<Option[]>(() => {
    if (!boot) return [];
    const out: Option[] = [];
    const n = scope === "all" ? 4 : 10;
    const found = (kind: string, id: string) => low.length >= 2 && hits.find((h) => h.kind === kind && h.ref === id);
    const clean = (s?: string) => s?.replace(/[\x02\x03]/g, "");
    if (scope === "all" || scope === "pieces")
      boot.pieces
        .filter(
          (p) =>
            !p.deletedAt &&
            (!low || p.title.toLowerCase().includes(low) || p.labels.some((l) => l.includes(low)) || found("piece", p.id)),
        )
        .sort(
          (a, b) =>
            Number(b.title.toLowerCase().includes(low)) - Number(a.title.toLowerCase().includes(low)) ||
            b.updatedAt.localeCompare(a.updatedAt),
        )
        .slice(0, n)
        .forEach((p) => {
          const h = found("piece", p.id);
          out.push({
            key: p.id,
            group: "My pieces",
            left: <DocIcon type={p.type} idea={p.status === "Idea"} />,
            title: p.title || "Untitled",
            note: low && h && !p.title.toLowerCase().includes(low) ? clean(h.snippet) : undefined,
            right: `${PIECE_TYPES[p.type].name} · ${when(p.updatedAt)}`,
            run: () => go(`/pieces/${p.id}`),
          });
        });
    if (scope === "all" || scope === "saved")
      boot.saved
        .filter((s) => !low || `${s.title} ${s.source} ${s.labels.join(" ")}`.toLowerCase().includes(low) || found("saved", s.id))
        .slice(0, n)
        .forEach((s) => {
          const h = found("saved", s.id);
          out.push({
            key: s.id,
            group: "Saved",
            left: (
              <span className="th">
                {s.image ? <img src={s.image} alt="" referrerPolicy="no-referrer" /> : <Art seed={s.id} />}
              </span>
            ),
            title: s.title,
            note: low && h && !s.title.toLowerCase().includes(low) ? clean(h.snippet) : undefined,
            right: `${s.kind} · ${s.source}`,
            run: () => go(`/saved/${s.id}`),
          });
        });
    if (scope === "all" || scope === "research") {
      if (term.length > 2)
        out.push({
          key: "ask",
          group: "Deep research",
          left: <Icon name="globe" />,
          title: `Research “${term}” on the web`,
          right: "Return",
          cmd: true,
          run: async () => {
            const job = await ask({ kind: "research", question: term });
            if (job) go(`/research/${job.id}`);
          },
        });
      else
        boot.research.slice(0, scope === "all" ? 2 : 8).forEach((r) =>
          out.push({
            key: r.id,
            group: "Deep research",
            left: <Icon name="clock" />,
            title: r.question,
            right: "Past research",
            cmd: true,
            run: () => go(`/research/${r.id}`),
          }),
        );
    }
    if (scope === "all" && (!low || "new piece start".includes(low)))
      out.push({
        key: "new",
        group: "Do",
        left: <Icon name="plus" />,
        title: "Start a new piece",
        right: "",
        cmd: true,
        run: () => set({ dialog: "new" }),
      });
    return out;
  }, [boot, hits, low, term, scope, ask, set]);

  const pick = (o: Option | undefined) => {
    if (!o) return;
    setOpen(false);
    setQ("");
    input.current?.blur();
    o.run();
  };
  const move = (n: number) => {
    const next = (at + n + options.length) % Math.max(1, options.length);
    setAt(next);
    list.current?.querySelector(`[data-i="${next}"]`)?.scrollIntoView({ block: "nearest" });
  };

  return (
    <div className="srch" ref={wrap}>
      <Icon name="search" />
      <input
        ref={input}
        value={q}
        placeholder="Search your pieces, saved articles, or the web"
        role="combobox"
        aria-expanded={open}
        aria-controls="spl"
        aria-activedescendant={open ? `so${at}` : undefined}
        aria-label="Search"
        autoComplete="off"
        onFocus={() => setOpen(true)}
        onChange={(e) => {
          setQ(e.target.value);
          setAt(0);
          setOpen(true);
        }}
        onKeyDown={(e) => {
          if (e.key === "ArrowDown" || e.key === "ArrowUp") {
            e.preventDefault();
            move(e.key === "ArrowDown" ? 1 : -1);
          } else if (e.key === "Enter") {
            e.preventDefault();
            pick(options[at]);
          } else if (e.key === "Escape") {
            setOpen(false);
            setQ("");
            input.current?.blur();
          }
        }}
      />
      <kbd>⌘K</kbd>
      {open && (
        <>
          <div className="sp-scrim" />
          <div className="sp" onMouseDown={(e) => e.preventDefault()}>
            <div className="sp-t" role="group" aria-label="Where to search">
              {SCOPES.map(([k, name]) => (
                <button
                  key={k}
                  aria-pressed={scope === k}
                  onClick={() => {
                    setScope(k);
                    setAt(0);
                  }}
                >
                  {name}
                </button>
              ))}
            </div>
            <div className="sp-l" id="spl" role="listbox" aria-label="Results" ref={list}>
              {options.length === 0 && <div className="none">Nothing matches that.</div>}
              {options.map((o, i) => (
                <div key={`${o.group}-${o.key}`}>
                  {(i === 0 || options[i - 1].group !== o.group) && <h3>{o.group}</h3>}
                  <div
                    className={`opt ${o.cmd ? "cmd" : ""}`}
                    role="option"
                    id={`so${i}`}
                    data-i={i}
                    aria-selected={i === at}
                    onClick={() => pick(o)}
                    onMouseMove={() => i !== at && setAt(i)}
                  >
                    {o.left}
                    <span className="t">
                      <Marked text={o.title} q={low} />
                      {o.note && <small>{o.note}</small>}
                    </span>
                    <span className="r">{o.right}</span>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </>
      )}
    </div>
  );
}
