/** Dynamic client registration (RFC 7591). Claude calls this once when the connector is added. */
import { NextResponse } from "next/server";
import { z } from "zod";
import { authConfigured } from "@/lib/auth/config";
import { redirectUriProblem, registerClient, SCOPE } from "@/lib/oauth/store";

const body = z.object({
  redirect_uris: z.array(z.string()).min(1).max(5),
  client_name: z.string().max(200).optional(),
  token_endpoint_auth_method: z.enum(["none", "client_secret_post", "client_secret_basic"]).default("none"),
  grant_types: z.array(z.string()).optional(),
  response_types: z.array(z.string()).optional(),
  scope: z.string().optional(),
});

export async function POST(request: Request) {
  if (!authConfigured()) return NextResponse.json({ error: "temporarily_unavailable" }, { status: 503 });
  const parsed = body.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: "invalid_client_metadata", error_description: parsed.error.issues[0]?.message }, { status: 400 });
  }
  const problem = parsed.data.redirect_uris.map(redirectUriProblem).find(Boolean);
  if (problem) return NextResponse.json({ error: "invalid_redirect_uri", error_description: problem }, { status: 400 });

  const method = parsed.data.token_endpoint_auth_method;
  const { id, secret } = await registerClient({
    name: parsed.data.client_name,
    redirectUris: parsed.data.redirect_uris,
    confidential: method !== "none",
  });
  return NextResponse.json(
    {
      client_id: id,
      ...(secret ? { client_secret: secret, client_secret_expires_at: 0 } : {}),
      client_id_issued_at: Math.floor(Date.now() / 1000),
      client_name: parsed.data.client_name,
      redirect_uris: parsed.data.redirect_uris,
      token_endpoint_auth_method: method,
      grant_types: ["authorization_code", "refresh_token"],
      response_types: ["code"],
      scope: SCOPE,
    },
    { status: 201, headers: { "Cache-Control": "no-store" } },
  );
}
