import { Suspense } from "react";
import Link from "next/link";
import { connection } from "next/server";
import { hasDatabase } from "@/db/client";
import { getLatestMasterCv } from "@/lib/master-cv-store";
import { getPhotoDataUrl } from "@/lib/photo";
import { defaultTemplateKey } from "@/templates";
import { Editor } from "./editor";

export const metadata = { title: "Editor · Paper Heron" };

export default function EditorPage() {
  return (
    <Suspense fallback={<p className="p-8 text-zinc-500">Loading the master CV…</p>}>
      <LoadEditor />
    </Suspense>
  );
}

async function LoadEditor() {
  await connection();
  if (!hasDatabase()) return <Message>Set DATABASE_URL in .env.local first, then import the master CV.</Message>;
  let latest: Awaited<ReturnType<typeof getLatestMasterCv>>;
  try {
    latest = await getLatestMasterCv();
  } catch (err) {
    return <Message>Can&apos;t read the master CV: {err instanceof Error ? err.message : String(err)}</Message>;
  }
  if (!latest) return <Message>No master CV saved yet. Run npm run cv:import -- private/master-cv.json.</Message>;
  const photo = await getPhotoDataUrl();
  return <Editor initial={latest.cv} initialVersion={latest.version} templateKey={defaultTemplateKey} photo={photo} />;
}

function Message({ children }: { children: React.ReactNode }) {
  return (
    <main className="mx-auto max-w-xl p-8 text-sm leading-6">
      <p>{children}</p>
      <p className="mt-4">
        <Link href="/" className="underline">
          Back home
        </Link>
      </p>
    </main>
  );
}
