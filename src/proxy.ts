/**
 * Local-only guard. Paper Heron has no sign-in yet, and the editor and PDF routes show the whole
 * CV, so until sign-in is built the app answers only on this computer:
 * - on Vercel, every request gets 503;
 * - elsewhere, only requests to localhost / 127.0.0.1 / ::1 get through.
 * Remove this once the owner-only sign-in (Phase 3) is in place.
 */
import { NextResponse, type NextRequest } from "next/server";

const LOCAL_HOSTS = new Set(["localhost", "127.0.0.1", "[::1]", "::1"]);

export function proxy(request: NextRequest) {
  const header = request.headers.get("host") ?? "";
  const host = header.startsWith("[") ? header.slice(0, header.indexOf("]") + 1) : header.split(":")[0];
  if (process.env.VERCEL || !LOCAL_HOSTS.has(host)) {
    return new NextResponse("Paper Heron has no sign-in yet, so it only runs on your own computer.", { status: 503 });
  }
  return NextResponse.next();
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico).*)"],
};
