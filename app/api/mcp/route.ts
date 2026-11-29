import { WebStandardStreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js";
import { signInRequired } from "@/lib/server/env";
import { createMcpServer } from "@/lib/server/mcp";
import { originOf } from "@/lib/server/oauth";
import { checkToken } from "@/lib/server/tokens";

export const maxDuration = 60;

/** The address Claude connects to. Each request stands alone, which suits Vercel. */
async function handle(req: Request): Promise<Response> {
  const origin = originOf(req);
  if (signInRequired() && !(await checkToken(req, ["claude"])))
    return Response.json(
      { error: "invalid_token", error_description: "Connect to Stet first." },
      {
        status: 401,
        headers: {
          "WWW-Authenticate": `Bearer resource_metadata="${origin}/.well-known/oauth-protected-resource/api/mcp", scope="stet"`,
        },
      },
    );
  const server = createMcpServer(origin);
  const transport = new WebStandardStreamableHTTPServerTransport({ sessionIdGenerator: undefined, enableJsonResponse: true });
  await server.connect(transport);
  return transport.handleRequest(req);
}

export { handle as GET, handle as POST, handle as DELETE };
