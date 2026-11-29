"use client";

import { useEffect, useState } from "react";
import { Icon } from "./icons";
import { downloadEverything, signOut } from "./platform";
import { go, useRoute } from "./router";
import { Search } from "./search";
import { useStore } from "./store";
import { IconButton, Menu } from "./ui";

const PLACES = [
  ["home", "/", "Home", "home"],
  ["pieces", "/pieces", "Pieces", "pages"],
  ["saved", "/saved", "Saved", "save"],
  ["research", "/research", "Research", "globe"],
] as const;

/** The shell around every screen: header, icon rail, and an optional second column and tool panel. */
export function Frame({
  sub,
  subKind,
  panel,
  panelLabel,
  focus,
  children,
  subLabel,
}: {
  sub?: React.ReactNode;
  subKind?: "wide";
  subLabel?: string;
  panel?: React.ReactNode;
  panelLabel?: string;
  focus?: boolean;
  children: React.ReactNode;
}) {
  const { view } = useRoute();
  const [drawer, setDrawer] = useState(false);
  const set = useStore((s) => s.set);
  const boot = useStore((s) => s.boot);
  const at = view === "write" || view === "review" ? "pieces" : view;

  useEffect(() => {
    const close = () => setDrawer(false);
    const open = () => setDrawer((d) => !d);
    window.addEventListener("popstate", close);
    window.addEventListener("stet-drawer", open);
    return () => {
      window.removeEventListener("popstate", close);
      window.removeEventListener("stet-drawer", open);
    };
  }, []);

  const initials = (boot?.settings.byline || "You")
    .split(/\s+/)
    .map((w) => w[0])
    .slice(0, 2)
    .join("")
    .toUpperCase();

  return (
    <div
      id="app"
      data-view={view}
      data-sub={sub ? (subKind === "wide" ? "wide" : "on") : undefined}
      data-panel={panel ? "open" : undefined}
      data-focus={focus ? "on" : undefined}
      data-drawer={drawer ? "on" : undefined}
    >
      <header id="top">
        <button className="mark" onClick={() => go("/")} aria-label="Stet, go home">
          <span>
            Stet
            <i />
          </span>
        </button>
        <Search />
        <div className="top-r">
          <button
            className="tic"
            aria-label="Settings"
            title="Settings"
            onClick={() => set({ dialog: "settings", settingsTab: "general" })}
          >
            <Icon name="settings" />
          </button>
          <Menu button={initials || "Y"} label="Profile" buttonClass="ava" className="thin right">
            {(close) => (
              <>
                <button
                  onClick={() => {
                    close();
                    set({ dialog: "settings", settingsTab: "claude" });
                  }}
                >
                  <b>Connect Claude</b>
                </button>
                <button
                  onClick={() => {
                    close();
                    void downloadEverything();
                  }}
                >
                  <b>Download everything</b>
                </button>
                {boot?.signIn && (
                  <button onClick={() => void signOut()}>
                    <b>Sign out</b>
                  </button>
                )}
              </>
            )}
          </Menu>
        </div>
      </header>
      <nav id="rail" aria-label="Main">
        {PLACES.map(([k, path, name, icon]) => (
          <button key={k} className="ri0" aria-current={at === k} aria-label={name} onClick={() => go(path)}>
            <span className="tip">{name}</span>
            <Icon name={icon} />
          </button>
        ))}
      </nav>
      {sub && (
        <nav
          id="sub"
          aria-label={subLabel ?? "Section"}
          onClick={(e) => (e.target as HTMLElement).closest("button") && setDrawer(false)}
        >
          {sub}
        </nav>
      )}
      <main id="main">{children}</main>
      {panel && (
        <aside id="panel" aria-label={panelLabel ?? "Tools"}>
          {panel}
        </aside>
      )}
      <div id="scrim" onClick={() => setDrawer(false)} />
    </div>
  );
}

/** On small screens the second column is a drawer, and this opens it. */
export const DrawerButton = ({ label }: { label: string }) => (
  <IconButton icon="list" label={label} className="burger" onClick={() => window.dispatchEvent(new Event("stet-drawer"))} />
);
