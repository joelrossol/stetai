import { body, owner } from "@/lib/server/http";
import { destroyPiece, getPiece, patchSchema, updatePiece } from "@/lib/server/pieces";

export const GET = owner((_req, { id }) => getPiece(id));
export const PATCH = owner(async (req, { id }) => updatePiece(id, await body(req, patchSchema)));
export const DELETE = owner((_req, { id }) => destroyPiece(id));
