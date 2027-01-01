"use client";

import { useState } from "react";

/** Copies one answer to the clipboard. Nothing is sent anywhere. */
export function CopyButton({ value, label }: { value: string; label: string }) {
  const [done, setDone] = useState(false);
  return (
    <button
      type="button"
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(value);
          setDone(true);
          setTimeout(() => setDone(false), 1500);
        } catch {
          setDone(false);
        }
      }}
      className={`shrink-0 rounded-full border px-2.5 py-1 text-xs font-medium transition ${
        done
          ? "border-teal-600 bg-teal-600 text-white"
          : "border-stone-200 text-stone-700 hover:bg-stone-100 dark:border-zinc-700 dark:text-zinc-200 dark:hover:bg-zinc-800"
      }`}
      aria-label={`Copy ${label}`}
    >
      {done ? "Copied" : "Copy"}
    </button>
  );
}
