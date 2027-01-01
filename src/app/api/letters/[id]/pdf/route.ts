/** A cover letter's one-page PDF, for the signed-in owner. */
import { NextResponse } from "next/server";
import { requestIsOwner } from "@/lib/auth/guard";
import { letterPdf, ToolError } from "@/lib/tailor/service";

export const maxDuration = 60;

export async function GET(request: Request, ctx: RouteContext<"/api/letters/[id]/pdf">) {
  if (!(await requestIsOwner(request))) return NextResponse.json({ error: "Sign in first." }, { status: 401 });
  const { id } = await ctx.params;
  try {
    const { pdf, fileName } = await letterPdf(id);
    return new NextResponse(new Uint8Array(pdf), {
      headers: {
        "Content-Type": "application/pdf",
        "Content-Disposition": `${new URL(request.url).searchParams.has("download") ? "attachment" : "inline"}; filename="${fileName}"`,
        "Cache-Control": "private, no-store",
      },
    });
  } catch (err) {
    const status = err instanceof ToolError ? 404 : 500;
    return NextResponse.json({ error: err instanceof Error ? err.message : String(err) }, { status });
  }
}
