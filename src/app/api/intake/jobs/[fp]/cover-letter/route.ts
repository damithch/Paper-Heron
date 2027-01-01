/**
 * GET /api/intake/jobs/{fingerprint}/cover-letter: the ready PDF, for Loft's server to pass on to the
 * owner behind Loft's own sign-in. Needs the shared secret; never public, never cached.
 */
import { NextResponse } from "next/server";
import { badFingerprint, denyUnlessLoft, json } from "@/lib/intake/http";
import { intakePdf, jobByFingerprint } from "@/lib/intake/service";

export const maxDuration = 60;

export async function GET(request: Request, ctx: RouteContext<"/api/intake/jobs/[fp]/cover-letter">) {
  const denied = denyUnlessLoft(request);
  if (denied) return denied;
  const { fp } = await ctx.params;
  const bad = badFingerprint(fp);
  if (bad) return bad;
  try {
    const job = await jobByFingerprint(fp);
    if (!job) return json({ error: "not_found", message: "No job has that fingerprint." }, 404);
    const file = await intakePdf(job, "cover-letter");
    if (!file) return json({ error: "not_ready", message: "This job has no ready file yet.", status: job.status }, 409);
    return new NextResponse(new Uint8Array(file.pdf), {
      headers: {
        "Content-Type": "application/pdf",
        "Content-Disposition": `attachment; filename="${file.fileName}"`,
        "Cache-Control": "private, no-store",
        "X-Content-Type-Options": "nosniff",
      },
    });
  } catch (err) {
    console.error("Loft PDF failed", err);
    return json({ error: "server_error", message: "The PDF couldn't be made. Try again later." }, 500);
  }
}
