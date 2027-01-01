"use client";
/**
 * Paper Heron's toasts: one small stack in the bottom corner for deletes (with Undo and a
 * countdown), saves, copies and errors. Hovering a toast pauses its countdown.
 */
import { createContext, useCallback, useContext, useEffect, useRef, useState } from "react";

export type ToastTone = "success" | "error" | "delete" | "info";
export type ToastInput = {
  title: string;
  body?: string;
  tone?: ToastTone;
  /** Milliseconds before it closes by itself. Defaults: 4 s, 8 s with an action, 7 s for errors. */
  duration?: number;
  action?: { label: string; onClick: () => void | Promise<void> };
  /** Runs when the toast closes without its action being pressed (for example, to finish a delete). */
  onExpire?: () => void;
};
type Toast = ToastInput & { id: number; tone: ToastTone; duration: number };

const Ctx = createContext<(t: ToastInput) => void>(() => {});
export const useToast = () => useContext(Ctx);

export function ToastProvider({ children }: { children: React.ReactNode }) {
  const [toasts, setToasts] = useState<Toast[]>([]);
  const next = useRef(1);
  const close = useCallback((id: number) => setToasts((ts) => ts.filter((t) => t.id !== id)), []);
  const push = useCallback((t: ToastInput) => {
    const tone = t.tone ?? "info";
    const duration = t.duration ?? (t.action ? 8000 : tone === "error" ? 7000 : 4000);
    const id = next.current++;
    setToasts((ts) => [...ts.slice(-3), { ...t, tone, duration, id }]);
  }, []);
  return (
    <Ctx.Provider value={push}>
      {children}
      <div aria-live="polite" className="pointer-events-none fixed inset-x-3 bottom-3 z-50 flex flex-col items-center gap-2 sm:inset-x-auto sm:right-5 sm:bottom-5 sm:items-end">
        {toasts.map((t) => (
          <ToastCard key={t.id} toast={t} onClose={() => close(t.id)} />
        ))}
      </div>
    </Ctx.Provider>
  );
}

const ICON: Record<ToastTone, React.ReactNode> = {
  success: <path d="m6 12 4 4 8-9" />,
  error: <path d="M12 8v5M12 16.5v.5M4 20h16L12 4z" />,
  delete: <path d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3" />,
  info: <path d="M12 11v6M12 7.5v.5M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18z" />,
};
const BAR: Record<ToastTone, string> = { success: "bg-teal-400", error: "bg-rose-400", delete: "bg-amber-300", info: "bg-sky-300" };
const RING: Record<ToastTone, string> = { success: "bg-teal-400/15 text-teal-300", error: "bg-rose-400/15 text-rose-300", delete: "bg-amber-300/15 text-amber-200", info: "bg-sky-300/15 text-sky-200" };

function ToastCard({ toast, onClose }: { toast: Toast; onClose: () => void }) {
  const [busy, setBusy] = useState(false);
  const acted = useRef(false);
  const left = useRef(toast.duration);
  const started = useRef(0);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  const expire = useCallback(() => {
    if (!acted.current) toast.onExpire?.();
    onClose();
  }, [toast, onClose]);
  const run = useCallback(() => {
    started.current = Date.now();
    timer.current = setTimeout(expire, left.current);
  }, [expire]);
  const pause = () => {
    clearTimeout(timer.current);
    left.current -= Date.now() - started.current;
  };
  useEffect(() => {
    run();
    return () => clearTimeout(timer.current);
  }, [run]);

  return (
    <div
      role={toast.tone === "error" ? "alert" : "status"}
      onMouseEnter={pause}
      onMouseLeave={run}
      className="ph-toast pointer-events-auto w-full max-w-sm overflow-hidden rounded-2xl bg-zinc-900/95 text-zinc-50 shadow-2xl shadow-black/30 ring-1 ring-white/10 backdrop-blur"
    >
      <div className="flex items-center gap-3 px-4 py-3">
        <span className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-full ${RING[toast.tone]}`}>
          <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth={1.9} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            {ICON[toast.tone]}
          </svg>
        </span>
        <div className="min-w-0 flex-1 text-sm leading-5">
          <p className="truncate font-medium">{toast.title}</p>
          {toast.body && <p className="text-[13px] text-zinc-400">{toast.body}</p>}
        </div>
        {toast.action ? (
          <button
            type="button"
            disabled={busy}
            onClick={async () => {
              acted.current = true;
              setBusy(true);
              clearTimeout(timer.current);
              try {
                await toast.action!.onClick();
              } finally {
                onClose();
              }
            }}
            className="shrink-0 rounded-full bg-white px-3.5 py-1.5 text-[13px] font-semibold text-zinc-900 transition hover:bg-zinc-200 disabled:opacity-60"
          >
            {busy ? "…" : toast.action.label}
          </button>
        ) : (
          <button type="button" onClick={expire} aria-label="Dismiss" className="shrink-0 rounded-full p-1.5 text-zinc-400 hover:bg-white/10 hover:text-zinc-100">
            <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" aria-hidden="true">
              <path d="M6 6l12 12M18 6 6 18" />
            </svg>
          </button>
        )}
      </div>
      <div className="h-[3px] bg-white/10">
        <div className={`ph-toast-bar h-full ${BAR[toast.tone]}`} style={{ animationDuration: `${toast.duration}ms` }} />
      </div>
    </div>
  );
}
