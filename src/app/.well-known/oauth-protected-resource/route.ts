import { NextResponse } from "next/server";
import { appOrigin } from "@/lib/auth/config";
import { protectedResourceMetadata } from "@/lib/oauth/metadata";

export async function GET(request: Request) {
  return NextResponse.json(protectedResourceMetadata(appOrigin(request)), { headers: { "Cache-Control": "no-store" } });
}
