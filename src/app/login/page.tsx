import { Suspense } from "react";
import { safeNext } from "@/lib/auth/safe-next";
import { signIn } from "./actions";

export const metadata = { title: "Sign in · Paper Heron" };

const ERRORS: Record<string, string> = {
  wrong: "That password isn't right.",
  locked: "Too many wrong passwords. Wait 15 minutes and try again.",
  setup: "Sign-in isn't set up yet: AUTH_SECRET and OWNER_PASSWORD_HASH are missing.",
};

export default function LoginPage({ searchParams }: PageProps<"/login">) {
  return (
    <main className="mx-auto flex w-full max-w-sm flex-1 flex-col justify-center gap-6 px-6 py-16">
      <h1 className="text-2xl font-semibold tracking-tight">Paper Heron</h1>
      <Suspense fallback={null}>
        <LoginForm searchParams={searchParams} />
      </Suspense>
    </main>
  );
}

async function LoginForm({ searchParams }: { searchParams: PageProps<"/login">["searchParams"] }) {
  const sp = await searchParams;
  const error = typeof sp.error === "string" ? ERRORS[sp.error] : undefined;
  return (
    <form action={signIn} className="flex flex-col gap-3">
      <input type="hidden" name="next" value={safeNext(sp.next)} />
      <label className="flex flex-col gap-1 text-sm">
        Password
        <input
          name="password"
          type="password"
          autoComplete="current-password"
          required
          autoFocus
          className="rounded border border-zinc-300 px-3 py-2 dark:border-zinc-700 dark:bg-zinc-900"
        />
      </label>
      {error && <p className="text-sm text-red-600">{error}</p>}
      <button type="submit" className="rounded bg-zinc-900 px-3 py-2 text-white dark:bg-zinc-100 dark:text-zinc-900">
        Sign in
      </button>
    </form>
  );
}
