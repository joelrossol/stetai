import { fail, say } from "@/components/store";
import { shrink } from "@/components/write/shrink";
import { exportZip } from "@/lib/local/export";
import { current } from "./current";
import { host } from "./host";

/** The installed app's side of components/platform.ts. */

/** Each save is a few writes to Claude's storage, so typing pauses a little longer before one is sent. */
export const SAVE_DELAY = 1500;
export const readsPages = (): boolean => false;
export const READS_LATER = true;

export const isUpload = (src: string): boolean => /^(\/_blob\/|data:image\/)/.test(src);

const dataUrl = (b: Blob): Promise<string> =>
  new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(String(r.result));
    r.onerror = () => reject(new Error("Couldn’t read that picture."));
    r.readAsDataURL(b);
  });

export async function uploadImage(file: File): Promise<string> {
  const small = await shrink(file);
  if (!/^image\/(jpeg|png|gif|webp)$/.test(small.type)) throw new Error("Use a JPEG, PNG, GIF or WebP picture.");
  // Pictures in the demo stay in this window with the rest of it.
  if (current().studio.demo) return dataUrl(small);
  const { assets } = await host();
  if (!assets) throw new Error("Pictures can’t be saved in this window.");
  try {
    return (await assets.upload(small)).url;
  } catch (e) {
    const code = (e as { code?: string })?.code;
    throw new Error(
      code === "quota_or_state"
        ? "Claude’s storage for pictures is full."
        : code === "too_large"
          ? "That picture is too large."
          : "Couldn’t save that picture. Try again.",
    );
  }
}

async function save(filename: string, data: Blob | Uint8Array): Promise<void> {
  const { downloads } = await host();
  if (!downloads) return say("Saving files isn’t available in this window.");
  try {
    await downloads.save({ filename, data });
  } catch (e) {
    const code = (e as { code?: string })?.code;
    if (code !== "declined") say("Couldn’t save that file. Try again.");
  }
}

export const saveText = (name: string, text: string, mime: string): Promise<void> => save(name, new Blob([text], { type: mime }));

export async function downloadEverything(): Promise<void> {
  try {
    const zip = await exportZip(current().studio);
    await save(`stet-${new Date().toISOString().slice(0, 10)}.zip`, zip);
  } catch (e) {
    fail(e);
  }
}

export const signOut = async (): Promise<void> => undefined;

/** The Claude app may choose a theme for the page. "System" goes back to that choice. */
export const SYSTEM_THEME: string | null = (window as { stetTheme?: string | null }).stetTheme ?? null;
