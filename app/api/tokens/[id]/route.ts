import { owner } from "@/lib/server/http";
import { revokeToken } from "@/lib/server/tokens";

export const DELETE = owner((_req, { id }) => revokeToken(id));
