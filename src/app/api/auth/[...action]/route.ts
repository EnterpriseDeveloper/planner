import { getAuth, requireTrustedOrigin } from "@/server/auth";
import { z } from "zod";
import { errorResponse, json, readBody } from "@/server/http";

export const runtime = "nodejs";

const credentials = z.strictObject({
  email: z.email().max(254),
  password: z.string().min(1).max(128),
});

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

    if (endpoint === "sign-in/email") await readBody(request.clone(), credentials);
    const result = await getAuth().handler(request);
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
