import { z } from "zod";
import type { Prisma } from "../generated/prisma/client";
import { sameLocation, type Scope } from "./access";
import { getDb } from "./db";
import { HttpError, json, readBody } from "./http";
import { toMinutes } from "./scheduling";
import { date, event, eventFields, id } from "./validation";

export const eventOrder = [
  { date: "asc" }, { start_time: "asc" }, { id: "asc" },
] satisfies Prisma.EventOrderByWithRelationInput[];

export function eventFilter(request: Request, scope: Scope = {}): Prisma.EventWhereInput {
  const params = new URL(request.url).searchParams;
  const start = params.get("start_date");
  const end = params.get("end_date");
  const where: Prisma.EventWhereInput = { ...scope };
  if (start || end) where.date = {
    gte: start ? date.parse(start) : undefined,
    lte: end ? date.parse(end) : undefined,
  };
  for (const key of ["calendar_id", "participant_id", "lecturer_id", "room_id"] as const) {
    const value = params.get(key);
    if (value) where[key] = id.parse(value);
  }
  return where;
}

type Links = Pick<z.infer<typeof eventFields>, "lecturer_id" | "participant_id" | "calendar_id" | "room_id">;

export async function eventLinks(db: Prisma.TransactionClient, scope: Scope, data: Links) {
  const [participant, lecturer, calendar, room] = await Promise.all([
    data.participant_id ? db.participant.findUniqueOrThrow({ where: { id: data.participant_id, ...scope } }) : null,
    data.lecturer_id ? db.lecturer.findUniqueOrThrow({ where: { id: data.lecturer_id, ...scope } }) : null,
    data.calendar_id ? db.calendar.findUniqueOrThrow({ where: { id: data.calendar_id, ...scope } }) : null,
    data.room_id ? db.room.findUniqueOrThrow({ where: { id: data.room_id, ...scope } }) : null,
  ]);
  const location_id = await sameLocation(scope, [participant, lecturer, calendar, room].filter((item) => item !== null));
  return { participant, lecturer, calendar, room, location_id };
}

export async function handleEvents(request: Request, scope: Scope, eventId: string | undefined) {
  const db = getDb();
  if (request.method === "GET") {
    return json(eventId
      ? await db.event.findUniqueOrThrow({ where: { id: eventId, ...scope } })
      : await db.event.findMany({ where: eventFilter(request, scope), orderBy: eventOrder }));
  }
  if (request.method === "POST" && !eventId) {
    const data = await readBody(request, event);
    const created = await db.$transaction(async (tx) => {
      const { location_id } = await eventLinks(tx, scope, data);
      return tx.event.create({ data: { ...data, location_id } });
    });
    return json(created, 201);
  }
  if (request.method === "PUT" && eventId) {
    const data = await readBody(request, eventFields.partial());
    if (!Object.keys(data).length) throw new HttpError(400, "Keine Daten zum Aktualisieren");
    const updated = await db.$transaction(async (tx) => {
      const current = await tx.event.findUniqueOrThrow({ where: { id: eventId, ...scope } });
      await eventLinks(tx, { location_id: current.location_id }, { ...current, ...data });
      return tx.event.update({ where: { id: eventId, location_id: current.location_id }, data });
    });
    return json(updated);
  }
  if (request.method === "DELETE" && eventId) {
    await db.event.delete({ where: { id: eventId, ...scope } });
    return json({ message: "Termin gelöscht" });
  }
  throw new HttpError(405, "Methode nicht erlaubt");
}

export function lecturerAppointments(lecturerId: string, filter: Prisma.EventWhereInput = {}) {
  return getDb().event.findMany({
    where: { ...filter, lecturer_id: lecturerId },
    orderBy: eventOrder,
    select: {
      id: true, title: true, topic: true, notes: true, date: true, start_time: true, end_time: true,
      participant: { select: { name: true } }, room: { select: { name: true } },
      calendar: { select: { name: true } },
    },
  });
}

export async function lecturerEvents(request: Request, lecturerId: string) {
  return json(await lecturerAppointments(lecturerId, eventFilter(request)));
}

export async function participantHistory(request: Request, scope: Scope, participantId: string) {
  const db = getDb();
  const [participant, events] = await Promise.all([
    db.participant.findUniqueOrThrow({ where: { id: participantId, ...scope } }),
    db.event.findMany({
      where: { ...eventFilter(request, scope), participant_id: participantId },
      include: { lecturer: { select: { name: true } } },
      orderBy: eventOrder,
    }),
  ]);

  const total_minutes = events.reduce(
    (total, item) => total + toMinutes(item.end_time) - toMinutes(item.start_time), 0,
  );
  return json({
    participant,
    events: events.map(({ lecturer, ...item }) => ({
      ...item, lecturer_name: lecturer?.name ?? "Kein Dozent",
    })),
    statistics: { total_events: events.length, total_minutes, total_ue: Math.round(total_minutes / 4.5) / 10 },
  });
}

type EventDraft = z.infer<typeof event>;
type AvailabilityFields = { availabilities: unknown; unavailabilities: unknown };
type SeriesPeople = {
  participant?: AvailabilityFields & { program_start: string | null; program_end: string | null };
  lecturer?: AvailabilityFields;
};

export async function bulkCreate(
  request: Request,
  scope: Scope,
  validateSeries?: (item: EventDraft, people: SeriesPeople) => void,
) {
  const data = await readBody(request, z.array(event).min(1).max(250));
  const events = await getDb().$transaction(async (tx) => {
    const references = (field: keyof Links) => {
      const values = [...new Set(data.flatMap((item) => item[field] ? [item[field]] : []))];
      return { id: { in: values }, ...scope };
    };
    const [participants, lecturers, calendars, rooms] = await Promise.all([
      tx.participant.findMany({ where: references("participant_id"), select: {
        id: true, location_id: true, unavailabilities: true, availabilities: true, program_start: true, program_end: true,
      } }),
      tx.lecturer.findMany({ where: references("lecturer_id"), select: {
        id: true, location_id: true, unavailabilities: true, availabilities: true,
      } }),
      tx.calendar.findMany({ where: references("calendar_id"), select: { id: true, location_id: true } }),
      tx.room.findMany({ where: references("room_id"), select: { id: true, location_id: true } }),
    ]);
    const index = <T extends { id: string }>(items: T[]) => new Map(items.map((item) => [item.id, item]));
    const participantIndex = index(participants);
    const lecturerIndex = index(lecturers);
    const calendarIndex = index(calendars);
    const roomIndex = index(rooms);
    function linked<T>(items: Map<string, T>, id: string | null | undefined) {
      if (!id) return undefined;
      const item = items.get(id);
      if (!item) throw new HttpError(404, "Verknüpfter Eintrag nicht gefunden.");
      return item;
    }
    const rows = [];
    let fallbackLocation = scope.location_id;
    for (const item of data) {
      const participant = linked(participantIndex, item.participant_id);
      const lecturer = linked(lecturerIndex, item.lecturer_id);
      const calendar = linked(calendarIndex, item.calendar_id);
      const room = linked(roomIndex, item.room_id);
      const links = [participant, lecturer, calendar, room].filter((link) => link !== undefined);
      if (!links.length && fallbackLocation === undefined) {
        const main = await tx.location.findFirst({ where: { is_main: true }, select: { id: true } });
        fallbackLocation = main?.id ?? null;
      }
      const location_id = await sameLocation(links.length ? scope : { location_id: fallbackLocation }, links);
      validateSeries?.(item, { participant, lecturer });
      rows.push({ ...item, location_id });
    }
    return tx.event.createManyAndReturn({ data: rows });
  });
  return json({ created: events.length, events }, 201);
}
