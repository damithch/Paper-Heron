/** The consent form posts here. Only the signed-in owner, from this site's own page, can approve. */
import { NextResponse } from "next/server";
import { appOrigin } from "@/lib/auth/config";
import { requestIsOwner } from "@/lib/auth/guard";
import { checkAuthorizeRequest, redirectWith } from "@/lib/oauth/authorize";
import { createCode } from "@/lib/oauth/store";
import { getDb, schema } from "@/db/client";

export async function POST(request: Request) {
  if (!(await requestIsOwner(request))) return NextResponse.json({ error: "Sign in first." }, { status: 401 });
  const origin = request.headers.get("origin");
  if (origin !== appOrigin(request)) return NextResponse.json({ error: "This form must be sent from Paper Heron's own page." }, { status: 403 });

  const form = new URLSearchParams(await request.text());
  const check = await checkAuthorizeRequest(form);
  if (!check.ok) {
    if (check.redirect) {
      return NextResponse.redirect(redirectWith(check.redirect, { error: check.error, error_description: check.description, state: check.state }), 303);
    }
    return NextResponse.json({ error: check.error, error_description: check.description }, { status: 400 });
  }
  const { req } = check;
  const iss = appOrigin(request);
  if (form.get("decision") !== "allow") {
    return NextResponse.redirect(redirectWith(req.redirectUri, { error: "access_denied", state: req.state, iss }), 303);
  }
  const code = await createCode({
    clientId: req.clientId,
    redirectUri: req.redirectUri,
    codeChallenge: req.codeChallenge,
    scope: req.scope,
    resource: req.resource,
  });
  await getDb()
    .insert(schema.events)
    .values({ actor: "owner", action: "oauth_client_approved", detail: { client: req.clientName, redirect_host: new URL(req.redirectUri).host } });
  return NextResponse.redirect(redirectWith(req.redirectUri, { code, state: req.state, iss }), 303);
}
