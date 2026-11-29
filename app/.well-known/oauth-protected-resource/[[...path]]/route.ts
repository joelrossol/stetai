import { originOf } from "@/lib/server/oauth";

export function GET(req: Request): Response {
  const o = originOf(req);
  return Response.json({
    resource: `${o}/api/mcp`,
    authorization_servers: [o],
    scopes_supported: ["stet"],
    bearer_methods_supported: ["header"],
    resource_name: "Stet",
  });
}
