/**
 * A small OAuth 2.1 authorization server for the MCP endpoint, built for one owner:
 * - dynamic client registration (RFC 7591), so Claude can register itself;
 * - authorization code with PKCE (S256 only), approved by the signed-in owner;
 * - opaque access tokens (1 hour) and rotating refresh tokens (30 days).
 * Codes, tokens and client secrets are random values stored only as SHA-256 hashes.
 */
import { createHash, randomBytes, timingSafeEqual } from "node:crypto";
import { and, eq, gt, isNull } from "drizzle-orm";
import { getDb, schema } from "@/db/client";
import { allowedRedirectHosts } from "@/lib/auth/config";

export const ACCESS_TTL_S = 3600;
export const REFRESH_TTL_S = 30 * 24 * 3600;
const CODE_TTL_S = 300;
export const SCOPE = "cv";

export const sha256 = (s: string) => createHash("sha256").update(s).digest("hex");
const random = (bytes = 32) => randomBytes(bytes).toString("base64url");

function sameHash(a: string, b: string): boolean {
  const x = Buffer.from(a), y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
}

/** https only (http for localhost), no fragment, and the host must be on the allowed list. */
export function redirectUriProblem(uri: string): string | null {
  let url: URL;
  try {
    url = new URL(uri);
  } catch {
    return `Not a valid URL: ${uri}`;
  }
  const local = url.hostname === "localhost" || url.hostname === "127.0.0.1";
  if (url.protocol !== "https:" && !(local && url.protocol === "http:")) return `Redirect URIs must use https: ${uri}`;
  if (url.hash) return `Redirect URIs can't have a fragment: ${uri}`;
  const hosts = allowedRedirectHosts();
  if (!hosts.some((h) => url.hostname === h || url.hostname.endsWith(`.${h}`))) {
    return `Redirect host ${url.hostname} isn't allowed. Allowed: ${hosts.join(", ")} (set OAUTH_REDIRECT_HOSTS to change).`;
  }
  return null;
}

export async function registerClient(input: { name?: string; redirectUris: string[]; confidential: boolean }) {
  const id = `ph_${random(18)}`;
  const secret = input.confidential ? random(32) : null;
  await getDb()
    .insert(schema.oauthClients)
    .values({ id, secretHash: secret ? sha256(secret) : null, name: input.name?.slice(0, 100) ?? null, redirectUris: input.redirectUris });
  return { id, secret };
}

export async function getClient(id: string) {
  const [c] = await getDb().select().from(schema.oauthClients).where(eq(schema.oauthClients.id, id)).limit(1);
  return c ?? null;
}

/** A public client (no secret) passes; a confidential one must send its secret. */
export function clientSecretOk(client: { secretHash: string | null }, secret: string | null): boolean {
  if (!client.secretHash) return true;
  return Boolean(secret) && sameHash(sha256(secret!), client.secretHash);
}

export async function createCode(input: {
  clientId: string;
  redirectUri: string;
  codeChallenge: string;
  scope: string | null;
  resource: string | null;
}): Promise<string> {
  const code = random(32);
  await getDb()
    .insert(schema.oauthCodes)
    .values({ ...input, codeHash: sha256(code), expiresAt: new Date(Date.now() + CODE_TTL_S * 1000) });
  return code;
}

function s256(verifier: string): string {
  return createHash("sha256").update(verifier).digest("base64url");
}

export type TokenSet = { access_token: string; token_type: "Bearer"; expires_in: number; refresh_token: string; scope: string };

async function issueTokens(clientId: string, scope: string | null, resource: string | null): Promise<TokenSet> {
  const access = random(32), refresh = random(32);
  const now = Date.now();
  await getDb()
    .insert(schema.oauthTokens)
    .values([
      { tokenHash: sha256(access), kind: "access", clientId, scope, resource, expiresAt: new Date(now + ACCESS_TTL_S * 1000) },
      { tokenHash: sha256(refresh), kind: "refresh", clientId, scope, resource, expiresAt: new Date(now + REFRESH_TTL_S * 1000) },
    ]);
  return { access_token: access, token_type: "Bearer", expires_in: ACCESS_TTL_S, refresh_token: refresh, scope: scope ?? SCOPE };
}

export type GrantError = { error: "invalid_grant" | "invalid_request"; error_description: string };

export async function exchangeCode(input: {
  code: string;
  clientId: string;
  redirectUri: string | null;
  codeVerifier: string | null;
}): Promise<TokenSet | GrantError> {
  const db = getDb();
  const bad = (d: string): GrantError => ({ error: "invalid_grant", error_description: d });
  if (!input.codeVerifier || !/^[A-Za-z0-9._~-]{43,128}$/.test(input.codeVerifier)) {
    return { error: "invalid_request", error_description: "code_verifier is missing or malformed." };
  }
  // Mark the code used in the same statement that reads it, so it can be spent only once.
  const [row] = await db
    .update(schema.oauthCodes)
    .set({ usedAt: new Date() })
    .where(
      and(
        eq(schema.oauthCodes.codeHash, sha256(input.code)),
        isNull(schema.oauthCodes.usedAt),
        gt(schema.oauthCodes.expiresAt, new Date()),
      ),
    )
    .returning();
  if (!row) return bad("The code is unknown, expired or already used.");
  if (row.clientId !== input.clientId) return bad("The code was issued to another client.");
  if (input.redirectUri !== null && row.redirectUri !== input.redirectUri) return bad("redirect_uri doesn't match.");
  if (!sameHash(s256(input.codeVerifier), row.codeChallenge)) return bad("PKCE check failed.");
  return issueTokens(row.clientId, row.scope, row.resource);
}

export async function refreshTokens(input: { refreshToken: string; clientId: string }): Promise<TokenSet | GrantError> {
  const db = getDb();
  const [row] = await db
    .update(schema.oauthTokens)
    .set({ revokedAt: new Date() })
    .where(
      and(
        eq(schema.oauthTokens.tokenHash, sha256(input.refreshToken)),
        eq(schema.oauthTokens.kind, "refresh"),
        isNull(schema.oauthTokens.revokedAt),
        gt(schema.oauthTokens.expiresAt, new Date()),
      ),
    )
    .returning();
  if (!row || row.clientId !== input.clientId) {
    return { error: "invalid_grant", error_description: "The refresh token is unknown, expired or already used." };
  }
  return issueTokens(row.clientId, row.scope, row.resource);
}

/** The client id for a valid, unexpired, unrevoked access token, or null. */
export async function verifyAccessToken(token: string): Promise<{ clientId: string; resource: string | null } | null> {
  if (!token || token.length > 200) return null;
  const [row] = await getDb()
    .select({ clientId: schema.oauthTokens.clientId, resource: schema.oauthTokens.resource })
    .from(schema.oauthTokens)
    .where(
      and(
        eq(schema.oauthTokens.tokenHash, sha256(token)),
        eq(schema.oauthTokens.kind, "access"),
        isNull(schema.oauthTokens.revokedAt),
        gt(schema.oauthTokens.expiresAt, new Date()),
      ),
    )
    .limit(1);
  return row ?? null;
}
