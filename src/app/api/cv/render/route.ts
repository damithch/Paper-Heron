/**
 * Renders a CV to PDF with the page check, trim order and parse check.
 *
 * POST { doc, templateKey?, format?: "json" | "pdf" }
 *   doc is a master CV (the editor sends its unsaved copy). "json" returns the report only;
 *   "pdf" returns the file, with the report in the X-Paper-Heron-Report header (base64 JSON).
 * GET  returns the latest saved master CV as a PDF download.
 *
 * Owner only: src/proxy.ts asks for the session, and each handler checks it again.
 */
import { NextResponse } from "next/server";
import { z } from "zod";
import { hasDatabase } from "@/db/client";
import { masterCvSchema, type MasterCv } from "@/lib/master-cv-schema";
import { getLatestMasterCv } from "@/lib/master-cv-store";
import { renderCv, type RenderResult } from "@/lib/pdf/render-cv";
import { requestIsOwner } from "@/lib/auth/guard";

export const maxDuration = 60;

const body = z.object({
  doc: masterCvSchema,
  templateKey: z.string().optional(),
  format: z.enum(["json", "pdf"]).default("json"),
});

function report(r: RenderResult) {
  return {
    fileName: r.fileName,
    pages: r.pages,
    pageLimit: r.pageLimit,
    fits: r.fits,
    trimLog: r.trimLog,
    stoppedBecause: r.stoppedBecause,
    parse: r.parse,
    sizeKb: Math.round(r.pdf.length / 1024),
    renders: r.renders,
  };
}
export type RenderReport = ReturnType<typeof report>;

function pdfResponse(r: RenderResult) {
  return new NextResponse(new Uint8Array(r.pdf), {
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `attachment; filename="${r.fileName}"`,
      "Cache-Control": "no-store",
      "X-Paper-Heron-Report": Buffer.from(JSON.stringify(report(r))).toString("base64"),
    },
  });
}

export async function POST(request: Request) {
  if (!(await requestIsOwner(request))) return NextResponse.json({ error: "Sign in first." }, { status: 401 });
  const parsed = body.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json(
      { error: "The CV doesn't match the master CV format.", issues: parsed.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`) },
      { status: 400 },
    );
  }
  try {
    const result = await renderCv(parsed.data.doc as MasterCv, { templateKey: parsed.data.templateKey });
    return parsed.data.format === "pdf" ? pdfResponse(result) : NextResponse.json(report(result));
  } catch (err) {
    return NextResponse.json({ error: err instanceof Error ? err.message : String(err) }, { status: 500 });
  }
}

export async function GET(request: Request) {
  if (!(await requestIsOwner(request))) return NextResponse.json({ error: "Sign in first." }, { status: 401 });
  if (!hasDatabase()) return NextResponse.json({ error: "No database configured." }, { status: 503 });
  const latest = await getLatestMasterCv();
  if (!latest) return NextResponse.json({ error: "No master CV saved yet." }, { status: 404 });
  try {
    return pdfResponse(await renderCv(latest.cv));
  } catch (err) {
    return NextResponse.json({ error: err instanceof Error ? err.message : String(err) }, { status: 500 });
  }
}
