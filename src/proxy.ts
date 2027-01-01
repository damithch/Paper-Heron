/**
 * Owner-only gate for the whole app.
 *
 * - If sign-in isn't set up (AUTH_SECRET, the GitHub app settings or OWNER_GITHUB_ID missing),
 *   the app stays locked: 503 on Vercel, and only localhost requests get through elsewhere.
 * - Otherwise every page and API route needs the owner's session cookie. Pages without it go to
 *   /login; API routes get 401.
 * - Open without a session: the sign-in page and GitHub sign-in routes, the OAuth discovery and token endpoints that MCP
 *   clients call, /api/mcp, which checks its own OAuth bearer token, and /api/intake/*, which checks
 *   Loft's shared secret.
 *
 * Route handlers and server actions check the session again; this is the first line, not the only one.
 */
import { NextResponse, type NextRequest } from "next/server";
import { authConfigured, SESSION_COOKIE } from "@/lib/auth/config";
import { verifySessionValue } from "@/lib/auth/session";

const LOCAL_HOSTS = new Set(["localhost", "127.0.0.1", "[::1]", "::1"]);

const OPEN_PATHS = ["/login", "/auth/github", "/auth/github/callback", "/oauth/register", "/oauth/token", "/api/mcp"];
// /api/intake/ is Loft's server-to-server door; each route checks the LOFT_INTAKE_SECRET bearer token.
const OPEN_PREFIXES = ["/.well-known/", "/api/intake/"];

function isOpen(pathname: string): boolean {
  return OPEN_PATHS.includes(pathname) || OPEN_PREFIXES.some((p) => pathname.startsWith(p));
}

export async function proxy(request: NextRequest) {
  if (!authConfigured()) {
    const header = request.headers.get("host") ?? "";
    const host = header.startsWith("[") ? header.slice(0, header.indexOf("]") + 1) : header.split(":")[0];
    if (process.env.VERCEL || !LOCAL_HOSTS.has(host)) {
      return new NextResponse("Paper Heron's sign-in isn't set up, so it only runs on your own computer.", { status: 503 });
    }
    return NextResponse.next();
  }

  const { pathname, search } = request.nextUrl;
  if (isOpen(pathname)) return NextResponse.next();
  if (await verifySessionValue(request.cookies.get(SESSION_COOKIE)?.value)) return NextResponse.next();

  if (pathname.startsWith("/api/")) {
    return NextResponse.json({ error: "Sign in first." }, { status: 401 });
  }
  const login = request.nextUrl.clone();
  login.pathname = "/login";
  login.search = `?next=${encodeURIComponent(pathname + search)}`;
  return NextResponse.redirect(login);
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico|icon\\d*\\.(?:svg|png)|apple-icon\\.png).*)"],
};
