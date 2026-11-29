import { body, owner } from "@/lib/server/http";
import { deleteSaved, getSaved, savedPatch, updateSaved } from "@/lib/server/saved";

export const GET = owner((_req, { id }) => getSaved(id));
export const PATCH = owner(async (req, { id }) => updateSaved(id, await body(req, savedPatch)));
export const DELETE = owner((_req, { id }) => deleteSaved(id));
