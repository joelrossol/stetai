"use client";

import { signOut as leave } from "@/app/login/actions";
import { api } from "./api";
import { shrink } from "./write/shrink";

/** What differs between the web version and the installed app. The app swaps this file for its own (native/platform.ts). */

/** How long typing pauses before a save is sent. */
export const SAVE_DELAY = 800;
/** Whether a saved link's page can be read for its title and text. */
export const READS_PAGES = true;
/** Whether an empty studio offers a sample one. The app has a separate demo instead. */
export const SAMPLES_IN_STUDIO = true;

export const isUpload = (src: string): boolean => src.startsWith("/api/files/");

export async function uploadImage(file: File): Promise<string> {
  const form = new FormData();
  form.set("file", await shrink(file), file.name);
  return (await api<{ url: string }>("/api/files", { form })).url;
}

function download(href: string, name: string): void {
  const a = document.createElement("a");
  a.href = href;
  a.download = name;
  a.click();
}

export async function saveText(name: string, text: string, mime: string): Promise<void> {
  const url = URL.createObjectURL(new Blob([text], { type: mime }));
  download(url, name);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export async function downloadEverything(): Promise<void> {
  download("/api/export", "");
}

export const signOut = (): Promise<void> => leave();

/** Following the system means following nothing in particular here. */
export const SYSTEM_THEME: string | null = null;
