"use client";

import { useState } from "react";
import { PIECE_TYPES, STATUSES, type PieceType } from "@/lib/catalog";
import type { Folder, PieceMeta } from "@/lib/types";
import { api } from "./api";
import { DrawerButton, Frame } from "./frame";
import { NewTile, Tile } from "./home";
import { DocIcon, Icon } from "./icons";
import { go } from "./router";
import { fail, say, useStore, type Filters } from "./store";
import { IconButton, MONTHS_LONG, Seg, day, when } from "./ui";

type SortKey = "updatedAt" | "createdAt" | "publishedAt" | "title" | "type" | "words" | "status";
type GroupKey = "none" | "type" | "month" | "folder" | "status";
const SORTS: [SortKey, string][] = [
  ["updatedAt", "Last edited"],
  ["createdAt", "Created"],
  ["publishedAt", "Published"],
  ["title", "Title"],
  ["type", "Type"],
  ["words", "Length"],
  ["status", "Progress"],
];
const ASCENDING: SortKey[] = ["title", "type", "status"];

function remember<T>(key: string, fallback: T): T {
  try {
    return { ...fallback, ...JSON.parse(localStorage.getItem(key) ?? "{}") } as T;
  } catch {
    return fallback;
  }
}

function NavButton({
  name,
  icon,
  dot,
  n,
  on,
  onClick,
  folder,
  onRemove,
}: {
  name: string;
  icon?: string;
  dot?: string;
  n?: number;
  on: boolean;
  onClick: () => void;
  folder?: string;
  onRemove?: () => void;
}) {
  const [drop, setDrop] = useState(false);
  const takePiece = useStore((s) => s.takePiece);
  const isPiece = (e: React.DragEvent) => folder && e.dataTransfer.types.includes("text/stet-piece");
  return (
    <div className="nav-row">
      <button
        className={`nav ${drop ? "drop" : ""}`}
        aria-current={on}
        onClick={onClick}
        onDragOver={(e) => {
          if (!isPiece(e)) return;
          e.preventDefault();
          setDrop(true);
        }}
        onDragLeave={() => setDrop(false)}
        onDrop={async (e) => {
          setDrop(false);
          if (!isPiece(e)) return;
          e.preventDefault();
          const id = e.dataTransfer.getData("text/stet-piece");
          const before = useStore.getState().boot!.pieces.find((p) => p.id === id)?.folderId ?? null;
          const move = async (to: string | null) =>
            takePiece(await api(`/api/pieces/${id}`, { method: "PATCH", body: { folderId: to } }));
          try {
            await move(folder!);
            say(`Moved to ${name}`, "Undo", () => void move(before).catch(fail));
          } catch (err) {
            fail(err);
          }
        }}
      >
        {icon && <Icon name={icon} />}
        {dot !== undefined && <i className={`dot ${dot}`} />}
        <span>{name}</span>
        {n !== undefined && <span className="n">{n}</span>}
      </button>
      {onRemove && <IconButton icon="x" label={`Remove ${name}`} className="nav-x" onClick={onRemove} />}
    </div>
  );
}

function PiecesNav() {
  const boot = useStore((s) => s.boot)!;
  const f = useStore((s) => s.filters);
  const { set, patchBoot, label, load } = useStore.getState();
  const [adding, setAdding] = useState<"folder" | "label" | null>(null);
  const live = boot.pieces.filter((p) => !p.deletedAt);
  const trash = boot.pieces.length - live.length;
  const pick = (filters: Filters) => set({ filters });
  const inFolder = (p: PieceMeta, id: string) =>
    p.folderId === id || boot.folders.find((x) => x.id === p.folderId)?.parentId === id;
  const top = boot.folders.filter((x) => !x.parentId);

  const add = async (name: string) => {
    const kind = adding;
    setAdding(null);
    if (!name.trim()) return;
    if (kind === "label") return void (await label(name));
    try {
      // A new folder goes inside the one that's open, when that one can hold it.
      const parent = boot.folders.find((x) => x.id === f.folder && !x.parentId);
      const folder = await api<Folder>("/api/folders", { body: { name, parentId: parent?.id ?? null } });
      patchBoot({ folders: [...boot.folders, folder] });
    } catch (e) {
      fail(e);
    }
  };
  const removeFolder = async (x: Folder) => {
    try {
      await api(`/api/folders/${x.id}`, { method: "DELETE" });
      pick({});
      await load();
      say(`Removed ${x.name}. Its pieces are still here.`);
    } catch (e) {
      fail(e);
    }
  };
  const input = (
    <input
      className="rail-input"
      autoFocus
      placeholder={adding === "folder" ? "Folder name" : "Label name"}
      aria-label={adding === "folder" ? "Folder name" : "Label name"}
      onBlur={(e) => void add(e.target.value)}
      onKeyDown={(e) => {
        if (e.key === "Enter") e.currentTarget.blur();
        if (e.key === "Escape") setAdding(null);
      }}
    />
  );

  return (
    <div className="sub-s">
      <button className="pill lime wide" onClick={() => set({ dialog: "new" })}>
        <Icon name="plus" />
        New piece
      </button>
      <NavButton name="All pieces" n={live.length} on={!Object.values(f).some(Boolean)} onClick={() => pick({})} />
      <div className="sub-h">Type</div>
      {(Object.keys(PIECE_TYPES) as PieceType[]).map((k) => (
        <NavButton
          key={k}
          name={PIECE_TYPES[k].name}
          n={live.filter((p) => p.type === k).length}
          on={f.type === k}
          onClick={() => pick({ type: k })}
        />
      ))}
      <div className="sub-h">Progress</div>
      {STATUSES.map((s) => (
        <NavButton
          key={s}
          name={s}
          dot={s === "Idea" ? "" : s === "Draft" || s === "Revising" ? "half" : "full"}
          n={live.filter((p) => p.status === s).length}
          on={f.status === s}
          onClick={() => pick({ status: s })}
        />
      ))}
      <div className="sub-h">
        Folders
        <IconButton icon="plus" label="New folder" className="mini" onClick={() => setAdding("folder")} />
      </div>
      {adding === "folder" && input}
      {top.map((x) => (
        <div key={x.id}>
          <NavButton
            name={x.name}
            icon="folder"
            folder={x.id}
            n={live.filter((p) => inFolder(p, x.id)).length}
            on={f.folder === x.id}
            onClick={() => pick({ folder: x.id })}
            onRemove={f.folder === x.id ? () => void removeFolder(x) : undefined}
          />
          <div className="kids">
            {boot.folders
              .filter((c) => c.parentId === x.id)
              .map((c) => (
                <NavButton
                  key={c.id}
                  name={c.name}
                  icon="folder"
                  folder={c.id}
                  n={live.filter((p) => p.folderId === c.id).length}
                  on={f.folder === c.id}
                  onClick={() => pick({ folder: c.id })}
                  onRemove={f.folder === c.id ? () => void removeFolder(c) : undefined}
                />
              ))}
          </div>
        </div>
      ))}
      <div className="sub-h">
        Labels
        <IconButton icon="plus" label="New label" className="mini" onClick={() => setAdding("label")} />
      </div>
      {adding === "label" && input}
      {boot.labels.map((l) => (
        <NavButton
          key={l.id}
          name={l.name}
          icon="hash"
          n={live.filter((p) => p.labels.includes(l.name)).length}
          on={f.label === l.name}
          onClick={() => pick({ label: l.name })}
          onRemove={
            f.label === l.name
              ? async () => {
                  await api(`/api/labels/${l.id}`, { method: "DELETE" }).catch(fail);
                  pick({});
                  await load();
                }
              : undefined
          }
        />
      ))}
      {trash > 0 && (
        <>
          <div className="sub-h" />
          <NavButton name="Trash" icon="trash" n={trash} on={Boolean(f.trash)} onClick={() => pick({ trash: true })} />
        </>
      )}
    </div>
  );
}

export function Pieces() {
  const boot = useStore((s) => s.boot)!;
  const f = useStore((s) => s.filters);
  const { set, setTrash, patchBoot } = useStore.getState();
  const [q, setQ] = useState("");
  const [view, setView] = useState(() =>
    remember("stet-pieces", {
      layout: "grid" as "grid" | "list",
      sort: "updatedAt" as SortKey,
      asc: false,
      group: "none" as GroupKey,
    }),
  );
  const change = (p: Partial<typeof view>) => {
    const next = { ...view, ...p };
    setView(next);
    try {
      localStorage.setItem("stet-pieces", JSON.stringify(next));
    } catch {
      // The choice just won't be remembered.
    }
  };
  const folderName = (id: string | null) => boot.folders.find((x) => x.id === id)?.name ?? "Unfiled";
  const low = q.trim().toLowerCase();

  const rows = boot.pieces
    .filter((p) => Boolean(p.deletedAt) === Boolean(f.trash))
    .filter(
      (p) =>
        (!f.type || p.type === f.type) &&
        (!f.status || p.status === f.status) &&
        (!f.label || p.labels.includes(f.label)) &&
        (!f.folder || p.folderId === f.folder || boot.folders.find((x) => x.id === p.folderId)?.parentId === f.folder),
    )
    .filter((p) => !low || `${p.title} ${p.excerpt} ${p.labels.join(" ")}`.toLowerCase().includes(low));
  const val = (p: PieceMeta): string | number =>
    view.sort === "status"
      ? STATUSES.indexOf(p.status)
      : view.sort === "type"
        ? PIECE_TYPES[p.type].name
        : view.sort === "title"
          ? p.title.toLowerCase()
          : view.sort === "words"
            ? p.words
            : (p[view.sort] ?? "");
  rows.sort((a, b) => {
    const x = val(a);
    const y = val(b);
    return (x < y ? -1 : x > y ? 1 : 0) * (view.asc ? 1 : -1) || b.updatedAt.localeCompare(a.updatedAt);
  });
  const keyOf = (p: PieceMeta): string => {
    if (view.group === "type") return PIECE_TYPES[p.type].name;
    if (view.group === "folder") return folderName(p.folderId);
    if (view.group === "status") return p.status;
    if (view.group === "month") return `${MONTHS_LONG[day(p.updatedAt).getMonth()]} ${day(p.updatedAt).getFullYear()}`;
    return "";
  };
  const groups = new Map<string, PieceMeta[]>();
  rows.forEach((p) => groups.set(keyOf(p), [...(groups.get(keyOf(p)) ?? []), p]));

  const name = f.trash
    ? "Trash"
    : f.folder
      ? folderName(f.folder)
      : f.label
        ? `#${f.label}`
        : f.type
          ? PIECE_TYPES[f.type as PieceType].name
          : (f.status ?? "All pieces");
  const chip = f.folder ? folderName(f.folder) : f.label ? f.label : f.type ? PIECE_TYPES[f.type as PieceType].name : f.status;
  const th = (k: SortKey | null, text: string, cls = "") => (
    <th className={cls} aria-sort={k && view.sort === k ? (view.asc ? "ascending" : "descending") : undefined}>
      {k ? (
        <button onClick={() => change(view.sort === k ? { asc: !view.asc } : { sort: k, asc: ASCENDING.includes(k) })}>
          {text}
          {view.sort === k && <Icon name={view.asc ? "up" : "down"} />}
        </button>
      ) : (
        text
      )}
    </th>
  );
  const erase = async (p: PieceMeta) => {
    try {
      await api(`/api/pieces/${p.id}`, { method: "DELETE" });
      patchBoot({ pieces: boot.pieces.filter((x) => x.id !== p.id) });
    } catch (e) {
      fail(e);
    }
  };

  return (
    <Frame sub={<PiecesNav />} subLabel="Pieces">
      <div className="ph">
        <DrawerButton label="Filters" />
        <h1>{name}</h1>
      </div>
      <div className="tools">
        <label className="find">
          <Icon name="search" />
          <input
            placeholder="Filter these pieces"
            aria-label="Filter these pieces"
            value={q}
            onChange={(e) => setQ(e.target.value)}
          />
        </label>
        {chip && !f.trash && (
          <button className="chip" onClick={() => set({ filters: {} })}>
            {chip}
            <Icon name="x" />
          </button>
        )}
        <span className="sp1" />
        {!f.trash && (
          <>
            <label className="muted hide-s">
              Sort{" "}
              <select
                className="sel"
                value={view.sort}
                onChange={(e) => change({ sort: e.target.value as SortKey, asc: ASCENDING.includes(e.target.value as SortKey) })}
              >
                {SORTS.map(([k, t]) => (
                  <option key={k} value={k}>
                    {t}
                  </option>
                ))}
              </select>
            </label>
            <IconButton icon={view.asc ? "up" : "down"} label="Reverse order" onClick={() => change({ asc: !view.asc })} />
            <label className="muted hide-s">
              Group{" "}
              <select className="sel" value={view.group} onChange={(e) => change({ group: e.target.value as GroupKey })}>
                <option value="none">None</option>
                <option value="type">Type</option>
                <option value="month">Month</option>
                <option value="folder">Folder</option>
                <option value="status">Progress</option>
              </select>
            </label>
            <Seg
              className="ico"
              label="View"
              value={view.layout}
              onChange={(layout) => change({ layout })}
              options={[
                ["grid", <Icon key="g" name="grid" />, "Grid"],
                ["list", <Icon key="l" name="list" />, "List"],
              ]}
            />
          </>
        )}
      </div>
      <div className="scroll">
        {f.trash ? (
          <ul className="trash">
            <li className="muted">Pieces stay here until you erase them.</li>
            {rows.map((p) => (
              <li key={p.id}>
                <DocIcon type={p.type} />
                <span>
                  <b>{p.title || "Untitled"}</b>
                  <small>Deleted {when(p.deletedAt!)}</small>
                </span>
                <button className="pill line" onClick={() => void setTrash(p.id, false)}>
                  Restore
                </button>
                <EraseButton onErase={() => void erase(p)} />
              </li>
            ))}
            {rows.length === 0 && <li className="none">The Trash is empty.</li>}
          </ul>
        ) : view.layout === "grid" ? (
          <div className="gpad">
            {rows.length === 0 && (
              <div className="tiles">
                <NewTile />
              </div>
            )}
            {[...groups].map(([k, ps], i) => (
              <div key={k}>
                {k && (
                  <div className="h3 gh">
                    {k} <span className="muted mono">{ps.length}</span>
                  </div>
                )}
                <div className="tiles">
                  {i === 0 && !low && <NewTile />}
                  {ps.map((p) => (
                    <Tile key={p.id} piece={p} />
                  ))}
                </div>
              </div>
            ))}
          </div>
        ) : rows.length === 0 ? (
          <div className="none">
            <b>Nothing here yet</b>
            {low ? "No piece matches that." : "Start one with the New piece button."}
          </div>
        ) : (
          <table className="list">
            <thead>
              <tr>
                {th("title", "Title")}
                {th("type", "Type", "c-typ")}
                {th("status", "Progress", "c-sta")}
                {th(null, "Folder", "c-fol")}
                {th("words", "Words", "num c-wor")}
                {th("updatedAt", "Edited", "num")}
              </tr>
            </thead>
            {[...groups].map(([k, ps]) => (
              <tbody key={k}>
                {k && (
                  <tr className="grp">
                    <td colSpan={6}>
                      {k} <span className="muted mono">{ps.length}</span>
                    </td>
                  </tr>
                )}
                {ps.map((p) => (
                  <tr
                    key={p.id}
                    className="pc"
                    draggable
                    onDragStart={(e) => e.dataTransfer.setData("text/stet-piece", p.id)}
                    onClick={() => go(`/pieces/${p.id}`)}
                  >
                    <td className="ti">
                      <div>
                        <DocIcon type={p.type} idea={p.status === "Idea"} />
                        <span>
                          <button>{p.title || "Untitled"}</button>
                          <p>{p.excerpt}</p>
                        </span>
                      </div>
                    </td>
                    <td className="c-typ">{PIECE_TYPES[p.type].name}</td>
                    <td className="c-sta">
                      <span className="status" data-s={p.status}>
                        {p.status}
                      </span>
                    </td>
                    <td className="c-fol">{folderName(p.folderId)}</td>
                    <td className="num mono c-wor">{p.words ? p.words.toLocaleString() : ""}</td>
                    <td className="num">{when(p.updatedAt)}</td>
                  </tr>
                ))}
              </tbody>
            ))}
          </table>
        )}
      </div>
    </Frame>
  );
}

/** Erasing can't be undone, so it takes a second press. */
function EraseButton({ onErase }: { onErase: () => void }) {
  const [sure, setSure] = useState(false);
  return (
    <button
      className={`pill line ${sure ? "danger" : ""}`}
      onClick={() => (sure ? onErase() : setSure(true))}
      onBlur={() => setSure(false)}
    >
      {sure ? "Erase for good" : "Erase"}
    </button>
  );
}
