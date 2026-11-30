import { owner } from "@/lib/server/http";
import { start } from "@/lib/server/start";

/** Begins the real studio. From then on the demo can't be reached. */
export const POST = owner(() => start());
