import { owner } from "@/lib/server/http";
import { getVersion, restoreVersion } from "@/lib/server/pieces";

export const GET = owner((_req, { id, version }) => getVersion(id, version));
/** Restores the version. The current text is kept as a version first. */
export const POST = owner((_req, { id, version }) => restoreVersion(id, version));
