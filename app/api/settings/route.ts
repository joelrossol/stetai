import { body, owner } from "@/lib/server/http";
import { patchSettings, settingsPatch } from "@/lib/server/settings";

export const PATCH = owner(async (req) => patchSettings(await body(req, settingsPatch)));
