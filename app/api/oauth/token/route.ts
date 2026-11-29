import { exchangeCode, refreshTokens } from "@/lib/server/oauth";

const headers = { "Cache-Control": "no-store" };

export async function POST(req: Request): Promise<Response> {
  const f = new URLSearchParams(await req.text());
  const get = (k: string) => f.get(k) ?? "";
  if (get("grant_type") !== "authorization_code" && get("grant_type") !== "refresh_token")
    return Response.json({ error: "unsupported_grant_type" }, { status: 400, headers });
  const reply =
    get("grant_type") === "authorization_code"
      ? await exchangeCode({
          code: get("code"),
          clientId: get("client_id"),
          redirectUri: get("redirect_uri"),
          verifier: get("code_verifier"),
        })
      : await refreshTokens(get("refresh_token"), get("client_id"));
  return reply ? Response.json(reply, { headers }) : Response.json({ error: "invalid_grant" }, { status: 400, headers });
}
