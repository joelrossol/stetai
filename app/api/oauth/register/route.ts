import { z } from "zod";
import { redirectAllowed, registerClient } from "@/lib/server/oauth";

const schema = z.object({
  client_name: z.string().max(100).default("Claude"),
  redirect_uris: z.array(z.string().max(500)).min(1).max(10),
});

export async function POST(req: Request): Promise<Response> {
  const parsed = schema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return Response.json({ error: "invalid_client_metadata" }, { status: 400 });
  if (!parsed.data.redirect_uris.every(redirectAllowed))
    return Response.json(
      { error: "invalid_redirect_uri", error_description: "Only Claude can connect to this copy of Stet." },
      { status: 400 },
    );
  const c = await registerClient(parsed.data.client_name, parsed.data.redirect_uris);
  return Response.json(
    {
      client_id: c.id,
      client_name: c.name,
      redirect_uris: c.redirectUris,
      token_endpoint_auth_method: "none",
      grant_types: ["authorization_code", "refresh_token"],
      response_types: ["code"],
    },
    { status: 201 },
  );
}
