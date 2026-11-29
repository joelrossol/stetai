import { owner } from "@/lib/server/http";
import { searchAll } from "@/lib/server/search";

export const GET = owner((req) => searchAll(new URL(req.url).searchParams.get("q") ?? "", undefined, 20));
