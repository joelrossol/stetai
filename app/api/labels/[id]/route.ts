import { owner } from "@/lib/server/http";
import { deleteLabel } from "@/lib/server/organize";

export const DELETE = owner((_req, { id }) => deleteLabel(id));
