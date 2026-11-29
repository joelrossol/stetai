import { useStore } from "@/components/store";
import { host } from "./host";
import { back, forward, go } from "./router";

/** The Mac menu bar and the Dock icon. Nothing happens anywhere else. */

function icon(): string {
  const c = document.createElement("canvas");
  c.width = c.height = 512;
  const x = c.getContext("2d")!;
  x.fillStyle = "#1d2a22";
  x.beginPath();
  x.roundRect(24, 24, 464, 464, 104);
  x.fill();
  x.fillStyle = "#e9f0e9";
  x.font = '600 290px "Newsreader", Georgia, serif';
  x.textAlign = "center";
  x.textBaseline = "alphabetic";
  x.fillText("S", 256, 330);
  x.fillStyle = "#bcdcae";
  for (let i = 0; i < 4; i++) {
    x.beginPath();
    x.arc(256 + (i - 1.5) * 56, 404, 15, 0, 7);
    x.fill();
  }
  return c.toDataURL("image/png");
}

export async function dress(): Promise<void> {
  const { desktop } = await host();
  if (!desktop) return;
  const draw = () => void desktop.app?.dock.setIcon(icon()).catch(() => null);
  draw();
  void document.fonts
    ?.load('600 290px "Newsreader"')
    .then(draw)
    .catch(() => null);
  const inStudio = (f: () => void) => () => {
    if (useStore.getState().boot) f();
  };
  const key = (k: string) => document.dispatchEvent(new KeyboardEvent("keydown", { key: k, metaKey: true, bubbles: true }));
  await desktop.Menu?.setApplicationMenu([
    {
      label: "File",
      submenu: [
        { label: "New Piece", accelerator: "CmdOrCtrl+N", click: inStudio(() => useStore.getState().set({ dialog: "new" })) },
        { label: "Save a Version", accelerator: "CmdOrCtrl+S", click: inStudio(() => key("s")) },
      ],
    },
    { role: "editMenu" },
    {
      label: "Go",
      submenu: [
        { label: "Search", accelerator: "CmdOrCtrl+K", click: inStudio(() => key("k")) },
        { type: "separator" },
        { label: "Home", accelerator: "CmdOrCtrl+1", click: inStudio(() => go("/")) },
        { label: "Pieces", accelerator: "CmdOrCtrl+2", click: inStudio(() => go("/pieces")) },
        { label: "Saved", accelerator: "CmdOrCtrl+3", click: inStudio(() => go("/saved")) },
        { label: "Research", accelerator: "CmdOrCtrl+4", click: inStudio(() => go("/research")) },
        { type: "separator" },
        { label: "Back", accelerator: "CmdOrCtrl+[", click: back },
        { label: "Forward", accelerator: "CmdOrCtrl+]", click: forward },
      ],
    },
    { role: "windowMenu" },
  ]).catch(() => null);
}
