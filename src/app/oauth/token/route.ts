/** OAuth token endpoint: authorization_code (with PKCE) and refresh_token grants. */
import { NextResponse } from "next/server";
import { clientSecretOk, exchangeCode, getClient, refreshTokens } from "@/lib/oauth/store";

const noStore = { "Cache-Control": "no-store", Pragma: "no-cache" };
const fail = (error: string, description: string, status = 400) =>
  NextResponse.json({ error, error_description: description }, { status, headers: noStore });

export async function POST(request: Request) {
  const type = request.headers.get("content-type") ?? "";
  let form: URLSearchParams;
  if (type.includes("application/x-www-form-urlencoded")) form = new URLSearchParams(await request.text());
  else if (type.includes("application/json")) form = new URLSearchParams(Object.entries((await request.json().catch(() => ({}))) as Record<string, string>));
  else return fail("invalid_request", "Send the request as application/x-www-form-urlencoded.");

  // Client id and secret from HTTP Basic or from the form.
  let clientId = form.get("client_id");
  let secret = form.get("client_secret");
  const basic = request.headers.get("authorization");
  if (basic?.startsWith("Basic ")) {
    const [id, s] = Buffer.from(basic.slice(6), "base64").toString("utf8").split(":");
    clientId = decodeURIComponent(id ?? "");
    secret = decodeURIComponent(s ?? "");
  }
  if (!clientId) return fail("invalid_client", "client_id is missing.", 401);
  const client = await getClient(clientId);
  if (!client || !clientSecretOk(client, secret)) return fail("invalid_client", "Unknown client or wrong secret.", 401);

  const grant = form.get("grant_type");
  const result =
    grant === "authorization_code"
      ? await exchangeCode({
          code: form.get("code") ?? "",
          clientId,
          redirectUri: form.get("redirect_uri"),
          codeVerifier: form.get("code_verifier"),
        })
      : grant === "refresh_token"
        ? await refreshTokens({ refreshToken: form.get("refresh_token") ?? "", clientId })
        : { error: "unsupported_grant_type" as const, error_description: "Use authorization_code or refresh_token." };

  if ("error" in result) return fail(result.error, result.error_description);
  return NextResponse.json(result, { headers: noStore });
}
