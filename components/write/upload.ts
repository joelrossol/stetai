"use client";

import { api } from "../api";

const MAX_SIDE = 2000;

/** Shrinks big pictures before they're sent. Animated GIFs are left alone so they keep moving. */
async function shrink(file: File): Promise<Blob> {
  if (file.type === "image/gif") return file;
  const bmp = await createImageBitmap(file, { imageOrientation: "from-image" }).catch(() => null);
  if (!bmp) return file;
  const k = Math.min(1, MAX_SIDE / Math.max(bmp.width, bmp.height));
  if (k === 1 && file.size < 900_000) return file;
  const c = document.createElement("canvas");
  c.width = Math.round(bmp.width * k);
  c.height = Math.round(bmp.height * k);
  c.getContext("2d")!.drawImage(bmp, 0, 0, c.width, c.height);
  const out = await new Promise<Blob | null>((r) => c.toBlob(r, file.type === "image/png" ? "image/webp" : "image/jpeg", 0.86));
  return out && out.size < file.size ? out : file;
}

export async function uploadImage(file: File): Promise<string> {
  const form = new FormData();
  form.set("file", await shrink(file), file.name);
  return (await api<{ url: string }>("/api/files", { form })).url;
}

export const imagesIn = (list: FileList | null | undefined): File[] =>
  [...(list ?? [])].filter((f) => f.type.startsWith("image/"));
