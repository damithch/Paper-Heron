/**
 * OAuth consent page. The proxy sends the owner to /login first if they aren't signed in, then
 * back here. Approving lets the MCP client (Claude) use Paper Heron's tools as the owner.
 */
import { Suspense } from "react";
import { redirect } from "next/navigation";
import { checkAuthorizeRequest, redirectWith } from "@/lib/oauth/authorize";

export const metadata = { title: "Allow access · Paper Heron" };

export default function AuthorizePage({ searchParams }: PageProps<"/oauth/authorize">) {
  return (
    <main className="mx-auto flex w-full max-w-md flex-1 flex-col justify-center gap-6 px-6 py-16">
      <h1 className="text-2xl font-semibold tracking-tight">Paper Heron</h1>
      <Suspense fallback={null}>
        <Consent searchParams={searchParams} />
      </Suspense>
    </main>
  );
}

async function Consent({ searchParams }: { searchParams: PageProps<"/oauth/authorize">["searchParams"] }) {
  const sp = await searchParams;
  const check = await checkAuthorizeRequest(sp);
  if (!check.ok) {
    if (check.redirect) redirect(redirectWith(check.redirect, { error: check.error, error_description: check.description, state: check.state }));
    return <p className="text-sm text-red-600">This sign-in link isn&apos;t valid: {check.description}</p>;
  }
  const { req } = check;
  const host = new URL(req.redirectUri).host;
  const hidden: [string, string | null][] = [
    ["client_id", req.clientId],
    ["redirect_uri", req.redirectUri],
    ["code_challenge", req.codeChallenge],
    ["code_challenge_method", "S256"],
    ["response_type", "code"],
    ["state", req.state],
    ["scope", req.scope],
    ["resource", req.resource],
  ];
  return (
    <form method="post" action="/oauth/authorize/approve" className="flex flex-col gap-4 text-sm leading-6">
      <p>
        <strong>{req.clientName || "An app"}</strong> wants to use Paper Heron&apos;s CV tools: read your master CV and
        job queue, save tailored CVs and cover letters, and render PDFs. It can&apos;t send email or apply for jobs.
      </p>
      <p className="text-zinc-600 dark:text-zinc-400">After you choose, you go back to {host}.</p>
      {hidden.map(([k, v]) => (v ? <input key={k} type="hidden" name={k} value={v} /> : null))}
      <div className="flex gap-3">
        <button name="decision" value="allow" className="rounded bg-zinc-900 px-4 py-2 text-white dark:bg-zinc-100 dark:text-zinc-900">
          Allow
        </button>
        <button name="decision" value="deny" className="rounded border border-zinc-300 px-4 py-2 dark:border-zinc-700">
          Deny
        </button>
      </div>
    </form>
  );
}
