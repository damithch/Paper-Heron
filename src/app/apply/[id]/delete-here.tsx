"use client";
import { useRouter } from "next/navigation";
import { DeleteJobButton } from "@/components/delete-job-button";

/** Delete from the apply kit page: goes back to the dashboard, where the Undo toast stays up. */
export function DeleteHere({ jobId, title, company }: { jobId: string; title: string; company: string | null }) {
  const router = useRouter();
  return <DeleteJobButton variant="text" jobId={jobId} title={title} company={company} onDeleted={() => router.push("/")} onRestored={() => router.push(`/apply/${jobId}`)} />;
}
