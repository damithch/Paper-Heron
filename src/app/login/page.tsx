import { Suspense } from "react";
import { safeNext } from "@/lib/auth/safe-next";

export const metadata = { title: "Sign in · Paper Heron" };

const ERRORS: Record<string, string> = {
  notowner: "That GitHub account isn't the owner of this Paper Heron.",
  expired: "The sign-in link expired or didn't match. Try again.",
  github: "GitHub didn't confirm the sign-in. Try again.",
  setup: "Sign-in isn't set up yet: the GitHub app settings are missing.",
};

export default function LoginPage({ searchParams }: PageProps<"/login">) {
  return (
    <main className="mx-auto flex w-full max-w-sm flex-1 flex-col justify-center gap-6 px-6 py-16">
      <h1 className="text-2xl font-semibold tracking-tight">Paper Heron</h1>
      <Suspense fallback={null}>
        <SignIn searchParams={searchParams} />
      </Suspense>
    </main>
  );
}

async function SignIn({ searchParams }: { searchParams: PageProps<"/login">["searchParams"] }) {
  const sp = await searchParams;
  const error = typeof sp.error === "string" ? ERRORS[sp.error] : undefined;
  const next = safeNext(sp.next);
  return (
    <div className="flex flex-col gap-3">
      {error && <p className="text-sm text-red-600">{error}</p>}
      <a
        href={`/auth/github?next=${encodeURIComponent(next)}`}
        className="rounded bg-zinc-900 px-3 py-2 text-center text-white dark:bg-zinc-100 dark:text-zinc-900"
      >
        Sign in with GitHub
      </a>
      <p className="text-xs text-zinc-500">Only the owner&apos;s GitHub account can sign in.</p>
    </div>
  );
}
