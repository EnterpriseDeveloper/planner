import { getActor, requestScope, requireAdmin } from "@/server/access";
import { requireTrustedOrigin } from "@/server/auth";
import { bulkCreate, handleEvents, lecturerEvents, participantHistory } from "@/server/events";
import { errorResponse, HttpError, json } from "@/server/http";
import { interpretCommand } from "@/server/interpret";
import { copyCalendar, handleLocations, handleResource, migrateLegacy, toggleCalendar } from "@/server/resources";
import { previewSeries, saveSeries } from "@/server/series";
import { handlePartners } from "@/server/staff";
import { scheduleSuggestions } from "@/server/suggestions";
import { exportSchedule } from "@/server/exports";
import { id } from "@/server/validation";

export const runtime = "nodejs";

async function handle(request: Request, context: { params: Promise<{ path?: string[] }> }) {
  try {
    const actor = await getActor(request.headers);
    if (!actor) throw new HttpError(401, "Anmeldung erforderlich.");
    if (request.method !== "GET") requireTrustedOrigin(request);

    const { path = [] } = await context.params;
    const [collection, key, action] = path;

    if (!collection && request.method === "GET") return json({ message: "Kalender API läuft" });
    if (actor.role === "lecturer") {
      if (path.length === 2 && collection === "lecturer" && key === "my-events" &&
          request.method === "GET" && actor.lecturer_id) {
        return await lecturerEvents(request, actor.lecturer_id);
      }
      throw new HttpError(403, "Dozenten können nur ihre eigenen Termine lesen.");
    }
    const scope = requestScope(request, actor);
    if (collection === "locations" && request.method === "GET" && path.length <= 2 && actor.role === "partner") {
      if (!actor.location_id) throw new HttpError(403, "Kein Zugriff auf einen Standort.");
      return await handleLocations(request, key ? id.parse(key) : undefined, actor.location_id);
    }
    if (collection === "locations" || collection === "partners") {
      requireAdmin(actor);
      if (path.length === 2 && collection === "locations" && key === "migrate" && request.method === "POST") {
        return await migrateLegacy();
      }
      if (path.length <= 2) {
        const resourceId = key ? id.parse(key) : undefined;
        return collection === "locations"
          ? await handleLocations(request, resourceId)
          : await handlePartners(request, resourceId);
      }
    }
    if (path.length === 2) {
      if (collection === "export" && request.method === "GET") return await exportSchedule(request, scope, key);
      if (collection === "calendars" && key === "copy" && request.method === "POST") {
        return await copyCalendar(request, scope);
      }
      if (collection === "series" && request.method === "POST") {
        if (key === "generate") return await previewSeries(request, scope);
        if (key === "create") return await saveSeries(request, scope);
      }
      if (collection === "ai" && request.method === "POST") {
        if (key === "interpret-chat") return await interpretCommand(request, scope);
        if (key === "schedule-suggestions") return await scheduleSuggestions(request, scope);
        if (key === "bulk-create-events") return await bulkCreate(request, scope);
      }
    }
    if (path.length === 3) {
      if (collection === "participants" && action === "events" && request.method === "GET") {
        return await participantHistory(request, scope, id.parse(key));
      }
      if (collection === "calendars" && action === "toggle" && request.method === "PATCH") {
        return await toggleCalendar(scope, id.parse(key));
      }
    }
    if (path.length === 1 || path.length === 2) {
      if (["events", "lecturers", "participants", "calendars", "programs", "rooms"].includes(collection)) {
        const resourceId = key ? id.parse(key) : undefined;
        return collection === "events"
          ? await handleEvents(request, scope, resourceId)
          : await handleResource(request, scope, collection, resourceId);
      }
    }
    throw new HttpError(404, "Route nicht gefunden");
  } catch (error) {
    return errorResponse(error);
  }
}

export { handle as GET, handle as POST, handle as PUT, handle as PATCH, handle as DELETE };
