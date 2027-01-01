/** Checks an authorization request's parameters, for the consent page and the approve route. */
import { getClient } from "./store";

export type AuthorizeRequest = {
  clientId: string;
  clientName: string | null;
  redirectUri: string;
  codeChallenge: string;
  state: string | null;
  scope: string | null;
  resource: string | null;
};

type Params = Record<string, string | string[] | undefined> | URLSearchParams;

function get(p: Params, key: string): string | null {
  const v = p instanceof URLSearchParams ? p.get(key) : p[key];
  return typeof v === "string" ? v : null;
}

/**
 * Returns the request, or a reason it can't go ahead. `redirectable` is true only once the client
 * and redirect URI are known good, so errors are sent back to the client only then.
 */
export async function checkAuthorizeRequest(
  p: Params,
): Promise<{ ok: true; req: AuthorizeRequest } | { ok: false; error: string; description: string; redirect?: string; state?: string | null }> {
  const clientId = get(p, "client_id");
  const redirectUri = get(p, "redirect_uri");
  if (!clientId) return { ok: false, error: "invalid_request", description: "client_id is missing." };
  const client = await getClient(clientId);
  if (!client) return { ok: false, error: "invalid_client", description: "This app isn't registered with Paper Heron." };
  const uris = client.redirectUris;
  const uri = redirectUri ?? (uris.length === 1 ? uris[0] : null);
  if (!uri || !uris.includes(uri)) {
    return { ok: false, error: "invalid_request", description: "redirect_uri doesn't match the registered one." };
  }
  const state = get(p, "state");
  const back = (error: string, description: string) => ({ ok: false as const, error, description, redirect: uri, state });
  if (get(p, "response_type") !== "code") return back("unsupported_response_type", "Only response_type=code is supported.");
  const challenge = get(p, "code_challenge");
  if (!challenge || !/^[A-Za-z0-9_-]{43}$/.test(challenge)) return back("invalid_request", "A PKCE code_challenge is required.");
  if (get(p, "code_challenge_method") !== "S256") return back("invalid_request", "code_challenge_method must be S256.");
  return {
    ok: true,
    req: {
      clientId,
      clientName: client.name,
      redirectUri: uri,
      codeChallenge: challenge,
      state,
      scope: get(p, "scope"),
      resource: get(p, "resource"),
    },
  };
}

export function redirectWith(uri: string, params: Record<string, string | null | undefined>): string {
  const url = new URL(uri);
  for (const [k, v] of Object.entries(params)) if (v) url.searchParams.set(k, v);
  return url.toString();
}
