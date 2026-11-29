import { body, owner } from "@/lib/server/http";
import { createPiece, createSchema } from "@/lib/server/pieces";

export const POST = owner(async (req) => createPiece(await body(req, createSchema)));
