import { owner } from "@/lib/server/http";
import { removeSamples } from "@/lib/server/start";

/** Takes out the samples an earlier version of Stet could add. */
export const DELETE = owner(() => removeSamples());
