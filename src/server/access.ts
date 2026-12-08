import { getSession } from "./auth";
import { getDb } from "./db";
import { HttpError } from "./http";
import { id } from "./validation";

export async function getActor(headers: Headers) {
  const session = await getSession(headers);
  if (!session) return null;
  return getDb().user.findUnique({
    where: { id: session.user.id, is_active: true },
    select: { id: true, name: true, email: true, role: true, location_id: true, lecturer_id: true },
  });
}

export type Actor = NonNullable<Awaited<ReturnType<typeof getActor>>>;
export type Scope = { location_id?: string | null };

export function requireAdmin(actor: Actor) {
  if (actor.role !== "admin") throw new HttpError(403, "Administratorrechte erforderlich.");
}

export function requestScope(request: Request, actor: Actor): Scope {
  const value = new URL(request.url).searchParams.get("location_id");
  const location = value === null ? undefined : id.parse(value);
  if (actor.role === "partner") {
    if (!actor.location_id || (location && location !== actor.location_id)) {
      throw new HttpError(403, "Kein Zugriff auf diesen Standort.");
    }
    return { location_id: actor.location_id };
  }
  return location === undefined ? {} : { location_id: location };
}

export async function defaultLocation(scope: Scope) {
  if (scope.location_id !== undefined) return scope.location_id;
  const main = await getDb().location.findFirst({ where: { is_main: true }, select: { id: true } });
  return main?.id ?? null;
}

export async function sameLocation(scope: Scope, records: { location_id: string | null }[]) {
  const location = scope.location_id !== undefined ? scope.location_id
    : records.length ? records[0].location_id : await defaultLocation(scope);
  if (records.some((record) => record.location_id !== location)) {
    throw new HttpError(422, "Verknüpfte Einträge müssen zum selben Standort gehören.");
  }
  return location;
}
