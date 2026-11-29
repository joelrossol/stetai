"use client";

import { useEffect } from "react";
import { NewPiece, SettingsDialog } from "./dialogs";
import { Home } from "./home";
import { useJobWatcher } from "./jobs";
import { Pieces } from "./pieces";
import { Research } from "./research";
import { ReviewView } from "./review";
import { useRoute } from "./router";
import { SavedView } from "./saved";
import { useStore } from "./store";
import { Toast } from "./ui";
import { Write } from "./write";

export function Studio() {
  const boot = useStore((s) => s.boot);
  const bootError = useStore((s) => s.bootError);
  const dialog = useStore((s) => s.dialog);
  const load = useStore((s) => s.load);
  const route = useRoute();

  useEffect(() => void load(), [load]);
  useJobWatcher();

  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      const t = e.target instanceof Element ? e.target : document.body;
      if (t.closest("input, textarea, select, [contenteditable='true'], dialog") || e.metaKey || e.ctrlKey || e.altKey) return;
      if (
        e.key.toLowerCase() === "n" &&
        !document.querySelector("dialog[open]") &&
        !window.location.pathname.includes("/review/")
      ) {
        e.preventDefault();
        useStore.getState().set({ dialog: "new" });
      }
    };
    document.addEventListener("keydown", key);
    return () => document.removeEventListener("keydown", key);
  }, []);

  if (!boot)
    return (
      <div className="boot">
        {bootError ? (
          <>
            <p>{bootError}</p>
            <button className="pill line" onClick={() => void load()}>
              Try again
            </button>
          </>
        ) : (
          <div className="mark big">
            <span>
              Stet
              <i />
            </span>
          </div>
        )}
      </div>
    );
  return (
    <>
      {route.view === "home" && <Home />}
      {route.view === "pieces" && <Pieces />}
      {route.view === "write" && <Write key={route.id} id={route.id!} />}
      {route.view === "review" && <ReviewView key={`${route.id}-${route.desk}`} id={route.id!} desk={route.desk!} />}
      {route.view === "saved" && <SavedView id={route.id} />}
      {route.view === "research" && <Research id={route.id} />}
      {dialog === "new" && <NewPiece />}
      {dialog === "settings" && <SettingsDialog />}
      <Toast />
    </>
  );
}
