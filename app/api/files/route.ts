import { saveFile } from "@/lib/server/files";
import { HttpError, owner } from "@/lib/server/http";

export const POST = owner(async (req) => {
  const form = await req.formData().catch(() => null);
  const file = form?.get("file");
  if (!(file instanceof File)) throw new HttpError(400, "Choose a picture to upload.");
  return saveFile(file.name, new Uint8Array(await file.arrayBuffer()));
});
