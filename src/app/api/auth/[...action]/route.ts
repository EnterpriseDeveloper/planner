import { getActor } from "@/server/access";
import { getAuth, requireTrustedOrigin } from "@/server/auth";
import { getDb } from "@/server/db";
import { z } from "zod";
import { errorResponse, json, readBody } from "@/server/http";

export const runtime = "nodejs";

const credentials = z.strictObject({
  email: z.email().max(254),
  password: z.string().min(1).max(128),
});

async function credentialState(email: string) {
  const account = await getDb().user.findUnique({
    where: { email, is_active: true },
    select: { id: true, session_revision: true },
  });
  return account ? account.id + ":" + account.session_revision : null;
}

export async function GET(request: Request, context: { params: Promise<{ action: string[] }> }) {
  const { action } = await context.params;
  if (action.join("/") !== "me") return json({ detail: "Route nicht gefunden" }, 404);
  try {
    const actor = await getActor(request.headers);
    if (!actor) return json({ detail: "Anmeldung erforderlich." }, 401);
    const location = actor.location_id ? await getDb().location.findUnique({
      where: { id: actor.location_id }, select: { name: true },
    }) : null;
    return json({ ...actor, location_name: location?.name ?? null });
  } catch (error) {
    return errorResponse(error);
  }
}

export async function POST(request: Request, context: { params: Promise<{ action: string[] }> }) {
  const { action } = await context.params;
  const endpoint = action.join("/");
  if (endpoint !== "sign-in/email" && endpoint !== "sign-out") {
    return json({ detail: "Route nicht gefunden" }, 404);
  }

  try {
    requireTrustedOrigin(request);
    const mediaType = request.headers.get("content-type")?.split(";", 1)[0].trim().toLowerCase();
    if (mediaType !== "application/json") {
      return json({ detail: "JSON-Anfrage erforderlich." }, 415);
    }

    const login = endpoint === "sign-in/email" ? await readBody(request.clone(), credentials) : null;
    const email = login?.email.toLowerCase();
    const before = email ? await credentialState(email) : null;
    const result = await getAuth().handler(request);
    if (result.ok && email && (!before || before !== await credentialState(email))) {
      // A password or assignment changed while Better Auth was verifying the request.
      return json({ detail: "Anmeldung oder Abmeldung fehlgeschlagen." }, 401);
    }
    if (result.ok) {
      const headers = new Headers({ "Cache-Control": "private, no-store" });
      for (const cookie of result.headers.getSetCookie()) headers.append("Set-Cookie", cookie);
      return new Response(null, { status: 200, headers });
    }
    const rejected = json({ detail: "Anmeldung oder Abmeldung fehlgeschlagen." }, result.status);
    const retryAfter = result.headers.get("Retry-After") ?? result.headers.get("X-Retry-After");
    if (retryAfter) rejected.headers.set("Retry-After", retryAfter);
    return rejected;
  } catch (error) {
    return errorResponse(error);
  }
}
