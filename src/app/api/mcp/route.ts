/**
 * The MCP endpoint (Streamable HTTP, stateless, JSON responses). Every request needs an OAuth
 * access token from Paper Heron's own authorization server; without one the response is 401
 * with a pointer to the discovery document, which is how Claude starts the sign-in.
 */
import { WebStandardStreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js";
import { NextResponse } from "next/server";
import { appOrigin, authConfigured } from "@/lib/auth/config";
import { createMcpServer } from "@/lib/mcp/server";
import { mcpResourceMetadataUrl } from "@/lib/oauth/metadata";
import { verifyAccessToken } from "@/lib/oauth/store";

export const maxDuration = 300;

async function handle(request: Request): Promise<Response> {
  if (!authConfigured()) return NextResponse.json({ error: "Sign-in isn't set up on this server." }, { status: 503 });
  const origin = appOrigin(request);
  const header = request.headers.get("authorization") ?? "";
  const token = header.startsWith("Bearer ") ? header.slice(7).trim() : "";
  const grant = token ? await verifyAccessToken(token) : null;
  if (!grant) {
    return NextResponse.json(
      { error: "invalid_token", error_description: token ? "The access token is invalid or expired." : "An access token is required." },
      {
        status: 401,
        headers: {
          "WWW-Authenticate": `Bearer realm="paper-heron", resource_metadata="${mcpResourceMetadataUrl(origin)}"${token ? ', error="invalid_token"' : ""}`,
        },
      },
    );
  }
  const server = createMcpServer(origin);
  const transport = new WebStandardStreamableHTTPServerTransport({ sessionIdGenerator: undefined, enableJsonResponse: true });
  await server.connect(transport);
  try {
    return await transport.handleRequest(request);
  } finally {
    // Stateless: one server per request.
    void transport.close();
    void server.close();
  }
}

export const POST = handle;
export const GET = handle;
export const DELETE = handle;
