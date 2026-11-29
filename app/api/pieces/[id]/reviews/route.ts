import { owner } from "@/lib/server/http";
import { latestReviews } from "@/lib/server/reviews";

export const GET = owner((_req, { id }) => latestReviews(id));
