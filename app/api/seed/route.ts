import { owner } from "@/lib/server/http";
import { addSamples, removeSamples } from "@/lib/server/seed";

/** Adds the sample pieces, library and a finished review, so the app can be tried before Claude is connected. */
export const POST = owner(() => addSamples());
export const DELETE = owner(() => removeSamples());
