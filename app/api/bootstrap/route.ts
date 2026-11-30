import { activeJobs, listResearch } from "@/lib/server/jobs";
import { signInRequired } from "@/lib/server/env";
import { owner } from "@/lib/server/http";
import { listFolders, listLabels } from "@/lib/server/organize";
import { listPieces } from "@/lib/server/pieces";
import { listSaved } from "@/lib/server/saved";
import { claudeStatus, getSettings } from "@/lib/server/settings";
import { startState } from "@/lib/server/start";
import type { Bootstrap } from "@/lib/types";

export const GET = owner(async (): Promise<Bootstrap> => {
  const [pieces, folders, labels, saved, research, settings, claude, jobs, start] = await Promise.all([
    listPieces(),
    listFolders(),
    listLabels(),
    listSaved(),
    listResearch(),
    getSettings(),
    claudeStatus(),
    activeJobs(),
    startState(),
  ]);
  return { pieces, folders, labels, saved, research, settings, claude, jobs, signIn: signInRequired(), demo: false, ...start };
});
