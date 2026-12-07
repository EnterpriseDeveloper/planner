import { getSession, requireTrustedOrigin } from "@/server/auth";
import { bulkCreate, handleEvents, participantHistory } from "@/server/events";
import { errorResponse, HttpError, json } from "@/server/http";
import { handleResource, toggleCalendar } from "@/server/resources";
import { scheduleSuggestions } from "@/server/suggestions";
import { exportSchedule } from "@/server/exports";
import { id } from "@/server/validation";

export const runtime = "nodejs";

async function handle(request: Request, context: { params: Promise<{ path?: string[] }> }) {
  try {
    const session = await getSession(request.headers);
    if (!session) throw new HttpError(401, "Anmeldung erforderlich.");
    if (request.method !== "GET") requireTrustedOrigin(request);

    const { path = [] } = await context.params;
    const [collection, key, action] = path;

    if (!collection && request.method === "GET") return json({ message: "Kalender API läuft" });
    if (path.length === 2) {
      if (collection === "export" && request.method === "GET") return await exportSchedule(request, key);
      if (collection === "ai" && request.method === "POST") {
        if (key === "schedule-suggestions") return await scheduleSuggestions(request);
        if (key === "bulk-create-events") return await bulkCreate(request);
      }
    }
    if (path.length === 3) {
      if (collection === "participants" && action === "events" && request.method === "GET") {
        return await participantHistory(request, id.parse(key));
      }
      if (collection === "calendars" && action === "toggle" && request.method === "PATCH") {
        return await toggleCalendar(id.parse(key));
      }
    }
    if (path.length === 1 || path.length === 2) {
      if (["events", "lecturers", "participants", "calendars", "programs"].includes(collection)) {
        const resourceId = key ? id.parse(key) : undefined;
        return collection === "events"
          ? await handleEvents(request, resourceId)
          : await handleResource(request, collection, resourceId);
      }
    }
    throw new HttpError(404, "Route nicht gefunden");
  } catch (error) {
    return errorResponse(error);
  }
}

export { handle as GET, handle as POST, handle as PUT, handle as PATCH, handle as DELETE };
