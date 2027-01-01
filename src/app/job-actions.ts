"use server";
/** Owner-only actions on a job from the dashboard and the apply kit page. */
import { revalidatePath } from "next/cache";
import { isOwner } from "@/lib/auth/guard";
import { purgeDeletedJobs, restoreJob, softDeleteJob } from "@/lib/jobs/delete";

type Result = { ok: true; title: string } | { ok: false; error: string };

export async function deleteJobAction(jobId: string): Promise<Result> {
  if (!(await isOwner())) return { ok: false, error: "Sign in first." };
  try {
    const job = await softDeleteJob(jobId);
    await purgeDeletedJobs().catch(() => 0);
    revalidatePath("/");
    revalidatePath("/skills");
    return { ok: true, title: job.title };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : String(err) };
  }
}

export async function restoreJobAction(jobId: string): Promise<Result> {
  if (!(await isOwner())) return { ok: false, error: "Sign in first." };
  try {
    const r = await restoreJob(jobId);
    if (!r.restored) return { ok: false, error: r.reason === "too_late" ? "It's too late to undo that delete." : "That job wasn't deleted." };
    revalidatePath("/");
    revalidatePath("/skills");
    return { ok: true, title: r.title };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : String(err) };
  }
}
