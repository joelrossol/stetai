"use client";

import { signOut as leave } from "@/app/login/actions";
import { server } from "./api";
import { local } from "./local";
import { fail } from "./store";
import { shrink } from "./write/shrink";

/** What differs between the web version and the installed app. The app swaps this file for its own (native/platform.ts). */

/** How long typing pauses before a save is sent. */
export const SAVE_DELAY = 800;
/** Whether a saved link's page can be read for its title and text. The demo asks for them instead. */
export const readsPages = (): boolean => !local();
/** Whether there's a way to read a page later, when it couldn't be read as it was saved. */
export const READS_LATER = false;

export const isUpload = (src: string): boolean =>
  src.startsWith("/api/files/") || (local() !== null && src.startsWith("data:image/"));

const dataUrl = (b: Blob): Promise<string> =>
  new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(String(r.result));
    r.onerror = () => reject(new Error("Couldn’t read that picture."));
    r.readAsDataURL(b);
  });

async function send(picture: Blob, name: string): Promise<string> {
  const form = new FormData();
  form.set("file", picture, name);
  return (await server<{ url: string }>("/api/files", { form })).url;
}

export async function uploadImage(file: File): Promise<string> {
  const small = await shrink(file);
  if (!local()) return send(small, file.name);
  // Pictures in the demo stay in this window with the rest of it. The server's rules apply, so any of them can be kept later.
  if (!/^image\/(jpeg|png|gif|webp)$/.test(small.type)) throw new Error("Use a JPEG, PNG, GIF or WebP picture.");
  if (small.size > 4_000_000) throw new Error("That picture is too large. Keep it under 4 MB.");
  return dataUrl(small);
}

/** Moves a picture added in the demo to the server, and gives its address there. */
export const keepPicture = async (src: string): Promise<string> => send(await (await fetch(src)).blob(), "picture");

function download(href: string, name: string): void {
  const a = document.createElement("a");
  a.href = href;
  a.download = name;
  a.click();
}

function saveFile(name: string, data: Blob): void {
  const url = URL.createObjectURL(data);
  download(url, name);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export async function saveText(name: string, text: string, mime: string): Promise<void> {
  saveFile(name, new Blob([text], { type: mime }));
}

export async function downloadEverything(): Promise<void> {
  const demo = local();
  if (!demo) return download("/api/export", "");
  try {
    saveFile("stet-demo.zip", new Blob([(await demo.zip()) as BlobPart], { type: "application/zip" }));
  } catch (e) {
    fail(e);
  }
}

export const signOut = (): Promise<void> => leave();

/** Following the system means following nothing in particular here. */
export const SYSTEM_THEME: string | null = null;
