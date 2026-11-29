"use client";

export { uploadImage } from "../platform";

export const imagesIn = (list: FileList | null | undefined): File[] =>
  [...(list ?? [])].filter((f) => f.type.startsWith("image/"));
