/** The top bar shared by the owner pages. */
import Link from "next/link";

export function TopBar({ current }: { current: "dashboard" | "skills" | "editor" }) {
  const item = (key: typeof current) =>
    key === current
      ? "rounded-full bg-stone-900 px-3 py-1.5 font-medium text-white dark:bg-zinc-100 dark:text-zinc-900"
      : "rounded-full px-3 py-1.5 text-stone-600 hover:bg-stone-200/70 hover:text-stone-900 dark:text-zinc-400 dark:hover:bg-zinc-800 dark:hover:text-zinc-100";
  return (
    <header className="sticky top-0 z-20 border-b border-stone-200/80 bg-stone-50/80 backdrop-blur-md dark:border-zinc-800/80 dark:bg-zinc-950/80">
      <a href="#main" className="sr-only focus:not-sr-only focus:absolute focus:left-4 focus:top-3 focus:rounded focus:bg-teal-700 focus:px-3 focus:py-1.5 focus:text-white">
        Skip to content
      </a>
      <div className="mx-auto flex h-14 max-w-6xl items-center gap-3 px-4 sm:px-6">
        <Link href="/" className="flex items-center gap-2 font-semibold tracking-tight" aria-label="Paper Heron dashboard">
          <HeronMark />
          <span className="hidden sm:inline">Paper Heron</span>
        </Link>
        <nav aria-label="Main" className="ml-auto flex items-center gap-1 text-sm">
          <Link href="/" aria-current={current === "dashboard" ? "page" : undefined} className={item("dashboard")}>
            Dashboard
          </Link>
          <Link href="/skills" aria-current={current === "skills" ? "page" : undefined} className={item("skills")}>
            Skill gaps
          </Link>
          <Link href="/editor" aria-current={current === "editor" ? "page" : undefined} className={item("editor")}>
            Master CV
          </Link>
          <form method="post" action="/logout">
            <button className="rounded-full px-3 py-1.5 text-stone-600 hover:bg-stone-200/70 hover:text-stone-900 dark:text-zinc-400 dark:hover:bg-zinc-800 dark:hover:text-zinc-100">
              Sign out
            </button>
          </form>
        </nav>
      </div>
    </header>
  );
}

/** Paper Heron's mark (same drawing as the favicon): an original heron silhouette. */
function HeronMark() {
  return (
    <svg viewBox="0 0 64 64" className="h-7 w-7" aria-hidden="true">
      <rect width="64" height="64" rx="14" fill="#fbf8f1" />
      <rect x="1.5" y="1.5" width="61" height="61" rx="12.5" fill="none" stroke="#1f4e79" strokeOpacity="0.18" strokeWidth="3" />
      <g fill="#1f4e79">
        <path d="M31 14.5 L50 17.5 L31 19.5 Z" />
        <circle cx="28.5" cy="16.5" r="4.5" />
        <path d="M25 14 Q19 11.5 15.5 13.5 Q20 14 24.5 17 Z" />
        <path d="M25 18 C19.5 22.5 20 28 25.5 31 C29 33 28.5 36 25 38.5 L31.5 40 C35.5 36 35.5 31 31 27.5 C27.5 25 28 22 31.5 19.5 Z" />
        <path d="M24 37 C31 33.5 41 34 46 39 L52 46 L42.5 44.5 C36 46 28 45 24 41 Z" />
      </g>
      <g stroke="#1f4e79" strokeWidth="3.2" strokeLinecap="round" fill="none">
        <path d="M34 44.5 L32.5 56" />
        <path d="M38.5 44.5 L40.5 56" />
      </g>
    </svg>
  );
}
