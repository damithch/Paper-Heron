"use client";
/**
 * Delete for one job: asks first in a dialog that names the job, deletes it, then shows a toast
 * with Undo for 8 seconds. The files go for good a little after that.
 */
import { useRef, useState } from "react";
import { deleteJobAction, restoreJobAction } from "@/app/job-actions";
import { useToast } from "@/components/toast";

export function DeleteJobButton({
  jobId,
  title,
  company,
  onDeleted,
  onRestored,
  variant = "icon",
}: {
  jobId: string;
  title: string;
  company?: string | null;
  onDeleted?: () => void;
  onRestored?: () => void;
  variant?: "icon" | "text";
}) {
  const toast = useToast();
  const dialog = useRef<HTMLDialogElement>(null);
  const [busy, setBusy] = useState(false);
  const name = company ? `${title} at ${company}` : title;

  async function confirm() {
    setBusy(true);
    const r = await deleteJobAction(jobId);
    setBusy(false);
    dialog.current?.close();
    if (!r.ok) {
      toast({ tone: "error", title: "Couldn't delete the job", body: r.error });
      return;
    }
    onDeleted?.();
    toast({
      tone: "delete",
      title: `${title} deleted`,
      body: "Its CV, letter and gaps go for good in 8 seconds.",
      action: {
        label: "Undo",
        onClick: async () => {
          const u = await restoreJobAction(jobId);
          if (u.ok) {
            onRestored?.();
            toast({ tone: "success", title: `${title} is back`, body: "Nothing was lost." });
          } else toast({ tone: "error", title: "Couldn't undo", body: u.error });
        },
      },
    });
  }

  return (
    <>
      {variant === "icon" ? (
        <button
          type="button"
          onClick={() => dialog.current?.showModal()}
          aria-label={`Delete ${name}`}
          title="Delete job"
          className="inline-flex h-9 w-9 items-center justify-center rounded-full text-stone-400 transition hover:bg-rose-50 hover:text-rose-600 dark:text-zinc-500 dark:hover:bg-rose-950/40 dark:hover:text-rose-400"
        >
          <TrashIcon />
        </button>
      ) : (
        <button
          type="button"
          onClick={() => dialog.current?.showModal()}
          className="inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-sm font-medium text-rose-700 hover:bg-rose-50 dark:text-rose-400 dark:hover:bg-rose-950/40"
        >
          <TrashIcon />
          Delete job
        </button>
      )}
      <dialog
        ref={dialog}
        aria-labelledby={`del-${jobId}`}
        className="m-auto w-[min(92vw,420px)] rounded-2xl bg-white p-0 text-stone-900 shadow-2xl backdrop:bg-stone-900/40 backdrop:backdrop-blur-sm dark:bg-zinc-900 dark:text-zinc-100"
      >
        <div className="flex flex-col gap-4 p-6">
          <span className="flex h-10 w-10 items-center justify-center rounded-full bg-rose-50 text-rose-600 dark:bg-rose-950/50 dark:text-rose-400">
            <TrashIcon />
          </span>
          <div>
            <h2 id={`del-${jobId}`} className="text-lg font-semibold tracking-tight">
              Delete {name}?
            </h2>
            <p className="mt-1 text-sm leading-6 text-stone-600 dark:text-zinc-400">
              Its tailored CVs, cover letter and skill gaps go too. You can undo for a few seconds, and Loft won&apos;t add this job again.
            </p>
          </div>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => dialog.current?.close()}
              className="rounded-full px-4 py-2 text-sm font-medium text-stone-700 hover:bg-stone-100 dark:text-zinc-300 dark:hover:bg-zinc-800"
            >
              Keep it
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={confirm}
              className="rounded-full bg-rose-600 px-4 py-2 text-sm font-semibold text-white hover:bg-rose-700 disabled:opacity-60"
            >
              {busy ? "Deleting…" : "Delete job"}
            </button>
          </div>
        </div>
      </dialog>
    </>
  );
}

function TrashIcon() {
  return (
    <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3" />
    </svg>
  );
}
