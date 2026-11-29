import { owner } from "@/lib/server/http";
import { listVersions, saveVersion } from "@/lib/server/pieces";

export const GET = owner((_req, { id }) => listVersions(id));
export const POST = owner(async (_req, { id }) => {
  await saveVersion(id, "Saved by you");
  return listVersions(id);
});
