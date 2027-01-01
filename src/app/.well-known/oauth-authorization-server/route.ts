import { NextResponse } from "next/server";
import { appOrigin } from "@/lib/auth/config";
import { authServerMetadata } from "@/lib/oauth/metadata";

export async function GET(request: Request) {
  return NextResponse.json(authServerMetadata(appOrigin(request)), { headers: { "Cache-Control": "no-store" } });
}
