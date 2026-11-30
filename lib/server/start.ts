import "server-only";
import { all, now, one, run } from "./db";
import { HttpError } from "./http";
import { deleteResearch } from "./jobs";
import { deleteFolder, deleteLabel, listLabels } from "./organize";
import { destroyPiece, listPieces, updatePiece } from "./pieces";
import { deleteSaved, listSaved } from "./saved";

/**
 * Whether the owner has begun using this studio. Until then they can look around the demo, which lives in their window
 * and never comes here. An earlier version of Stet put its samples in the database instead, and lists them under "samples".
 */

interface Samples {
  pieces: string[];
  saved: string[];
  folders: string[];
  labels: string[];
  research: string;
}

const samplesIn = async (): Promise<Samples | null> => {
  const row = await one("SELECT value FROM settings WHERE key = 'samples'");
  return row ? (JSON.parse(String(row.value)) as Samples) : null;
};

const markStarted = () =>
  run("INSERT INTO settings (key, value) VALUES ('started', ?) ON CONFLICT (key) DO NOTHING", [JSON.stringify(now())]);

export async function startState(): Promise<{ started: boolean; samples: boolean }> {
  const [row, samples] = await Promise.all([one("SELECT key FROM settings WHERE key = 'started'"), samplesIn()]);
  if (row) return { started: true, samples: samples !== null };
  // Anything of their own means they began before this was kept track of.
  const added = new Set([...(samples?.pieces ?? []), ...(samples?.saved ?? [])]);
  const ids = await all("SELECT id FROM pieces UNION ALL SELECT id FROM saved");
  const started = ids.some((r) => !added.has(String(r.id)));
  if (started) await markStarted();
  return { started, samples: samples !== null };
}

export async function start(): Promise<{ trashed: number }> {
  // Marked first: if taking the samples out fails partway, Settings still offers to finish.
  await markStarted();
  return (await samplesIn()) ? removeSamples() : { trashed: 0 };
}

/** Samples all carried this time, so one that has been worked on can be told apart. */
const SAMPLE_TIME = "T16:00:00.000Z";

/** Takes the samples out. Sample pieces that were worked on go to the Trash instead, in case there's something to keep. */
export async function removeSamples(): Promise<{ trashed: number }> {
  const added = await samplesIn();
  if (!added) throw new HttpError(404, "There are no samples to remove.");

  let trashed = 0;
  for (const p of (await listPieces()).filter((x) => added.pieces.includes(x.id))) {
    if (p.deletedAt) continue;
    const changed = !p.updatedAt.endsWith(SAMPLE_TIME);
    await updatePiece(p.id, { deleted: true });
    if (changed) trashed++;
    else await destroyPiece(p.id);
  }
  for (const s of (await listSaved()).filter((x) => added.saved.includes(x.id))) await deleteSaved(s.id);
  for (const id of added.folders) await deleteFolder(id);
  const inUse = new Set(
    (
      await all(
        "SELECT label_id AS id FROM piece_labels WHERE piece_id NOT IN (SELECT id FROM pieces WHERE deleted_at IS NOT NULL) UNION SELECT label_id FROM saved_labels",
      )
    ).map((r) => String(r.id)),
  );
  for (const l of await listLabels()) if (added.labels.includes(l.id) && !inUse.has(l.id)) await deleteLabel(l.id);
  if (await one("SELECT id FROM research WHERE id = ?", [added.research])) await deleteResearch(added.research);
  await run("DELETE FROM settings WHERE key = 'samples'");
  return { trashed };
}
