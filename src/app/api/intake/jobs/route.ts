/**
 * POST /api/intake/jobs: Loft queues a job for a tailored CV and cover letter.
 * Server-to-server only, with the shared secret. Idempotent on the Nosy Pigeon fingerprint:
 * 201 when the job is new, 200 with the existing job when that fingerprint was sent before.
 */
import { after } from "next/server";
import { appOrigin } from "@/lib/auth/config";
import { usable } from "@/lib/jobs/describe";
import { ensureJobDescription } from "@/lib/jobs/ensure";
import { denyUnlessLoft, json } from "@/lib/intake/http";
import { intakeJob, intakeStatus, RateLimited } from "@/lib/intake/service";
import { intakeBody, MAX_BODY_BYTES } from "@/lib/intake/validate";

// Room for reading a missing description from the job link after the response is sent.
export const maxDuration = 60;

export async function POST(request: Request) {
  const denied = denyUnlessLoft(request);
  if (denied) return denied;

  if (!(request.headers.get("content-type") ?? "").toLowerCase().startsWith("application/json")) {
    return json({ error: "unsupported_media_type", message: "Send JSON (Content-Type: application/json)." }, 415);
  }
  const declared = Number(request.headers.get("content-length") ?? "0");
  if (declared > MAX_BODY_BYTES) return json({ error: "too_large", message: `The body may be at most ${MAX_BODY_BYTES} bytes.` }, 413);
  const raw = await request.text();
  if (Buffer.byteLength(raw, "utf8") > MAX_BODY_BYTES) return json({ error: "too_large", message: `The body may be at most ${MAX_BODY_BYTES} bytes.` }, 413);

  let data: unknown;
  try {
    data = JSON.parse(raw);
  } catch {
    return json({ error: "bad_json", message: "The body isn't valid JSON." }, 400);
  }
  const parsed = intakeBody.safeParse(data);
  if (!parsed.success) {
    return json(
      { error: "invalid", message: "Some fields are missing or wrong.", issues: parsed.error.issues.map((i) => ({ field: i.path.join("."), message: i.message })) },
      422,
    );
  }

  try {
    const { job, created } = await intakeJob(parsed.data);
    // No usable description: read it from the link after answering Loft (plain page, then the
    // headless browser). If that fails the job is flagged needs_description for the owner.
    if (!job.deletedAt && !usable(job.adText) && (created || !job.adFetchNote)) {
      after(() =>
        ensureJobDescription(job.id).catch((err) => console.error("Reading the job description failed", err)),
      );
    }
    return json({ created, ...(await intakeStatus(job, appOrigin(request))) }, created ? 201 : 200);
  } catch (err) {
    if (err instanceof RateLimited) {
      return new Response(JSON.stringify({ error: "rate_limited", message: err.message }), {
        status: 429,
        headers: { "Content-Type": "application/json", "Cache-Control": "no-store", "Retry-After": "600" },
      });
    }
    console.error("Loft intake failed", err);
    return json({ error: "server_error", message: "The job couldn't be queued. Try again later." }, 500);
  }
}
