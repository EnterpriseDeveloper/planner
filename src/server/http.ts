import { z } from "zod";

export class HttpError extends Error {
  constructor(public status: number, message: string) {
    super(message);
  }
}

export async function readBody<T>(request: Request, schema: z.ZodType<T>): Promise<T> {
  const raw: unknown = await request.json().catch(() => {
    throw new HttpError(400, "Ungültiges JSON");
  });
  return schema.parse(raw);
}

export function json(value: unknown, status = 200) {
  return Response.json(value, {
    status,
    headers: { "Cache-Control": "private, no-store" },
  });
}

export function errorResponse(error: unknown) {
  if (error instanceof HttpError) return json({ detail: error.message }, error.status);
  if (error instanceof z.ZodError) {
    return json({ detail: error.issues[0]?.message ?? "Ungültige Daten" }, 422);
  }
  if (error && typeof error === "object" && "code" in error) {
    if (error.code === "P2025") return json({ detail: "Eintrag nicht gefunden" }, 404);
    if (error.code === "P2003") return json({ detail: "Verknüpfter Eintrag nicht gefunden" }, 422);
    const postgres = "meta" in error
      ? (error.meta as { driverAdapterError?: { cause?: { originalCode?: string } } })
      : undefined;
    if (error.code === "P2002" || postgres?.driverAdapterError?.cause?.originalCode === "23P01") {
      return json({ detail: "Der Termin überschneidet sich mit einem bestehenden Termin." }, 409);
    }
    if (postgres?.driverAdapterError?.cause?.originalCode === "23514") {
      return json({ detail: "Ungültiger Terminzeitraum." }, 422);
    }
  }
  console.error("Calendar API error", error instanceof Error ? error.name : "unknown");
  return json({ detail: "Interner Serverfehler" }, 500);
}
