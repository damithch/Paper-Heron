/**
 * GET /api/intake/jobs/{fingerprint}: Loft polls a job's status. When the job is ready, the
 * answer carries the file names and the addresses Loft fetches the PDFs from (with the same
 * secret). No CV content is in this answer.
 */
import { appOrigin } from "@/lib/auth/config";
import { badFingerprint, denyUnlessLoft, json } from "@/lib/intake/http";
import { intakeStatus, jobByFingerprint } from "@/lib/intake/service";

export async function GET(request: Request, ctx: RouteContext<"/api/intake/jobs/[fp]">) {
  const denied = denyUnlessLoft(request);
  if (denied) return denied;
  const { fp } = await ctx.params;
  const bad = badFingerprint(fp);
  if (bad) return bad;
  try {
    const job = await jobByFingerprint(fp);
    if (!job) return json({ error: "not_found", message: "No job has that fingerprint." }, 404);
    return json(await intakeStatus(job, appOrigin(request)));
  } catch (err) {
    console.error("Loft status failed", err);
    return json({ error: "server_error", message: "The status couldn't be read. Try again later." }, 500);
  }
}
