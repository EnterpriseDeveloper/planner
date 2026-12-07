import { z } from "zod";
import type { Prisma } from "../generated/prisma/client";
import { getDb } from "./db";
import { HttpError, json, readBody } from "./http";
import { toMinutes } from "./scheduling";
import { date, event, eventFields, id } from "./validation";

export const eventOrder = [
  { date: "asc" }, { start_time: "asc" }, { id: "asc" },
] satisfies Prisma.EventOrderByWithRelationInput[];

export function eventFilter(request: Request): Prisma.EventWhereInput {
  const params = new URL(request.url).searchParams;
  const start = params.get("start_date");
  const end = params.get("end_date");
  const where: Prisma.EventWhereInput = {};
  if (start || end) where.date = {
    gte: start ? date.parse(start) : undefined,
    lte: end ? date.parse(end) : undefined,
  };
  for (const key of ["calendar_id", "participant_id", "lecturer_id"] as const) {
    const value = params.get(key);
    if (value) where[key] = id.parse(value);
  }
  return where;
}

export async function handleEvents(request: Request, eventId: string | undefined) {
  const { event: events } = getDb();
  if (request.method === "GET") {
    return json(eventId
      ? await events.findUniqueOrThrow({ where: { id: eventId } })
      : await events.findMany({ where: eventFilter(request), orderBy: eventOrder }));
  }
  if (request.method === "POST" && !eventId) {
    return json(await events.create({ data: await readBody(request, event) }), 201);
  }
  if (request.method === "PUT" && eventId) {
    const data = await readBody(request, eventFields.partial());
    if (!Object.keys(data).length) throw new HttpError(400, "Keine Daten zum Aktualisieren");
    return json(await events.update({ where: { id: eventId }, data }));
  }
  if (request.method === "DELETE" && eventId) {
    await events.delete({ where: { id: eventId } });
    return json({ message: "Termin gelöscht" });
  }
  throw new HttpError(405, "Methode nicht erlaubt");
}

export async function participantHistory(request: Request, participantId: string) {
  const db = getDb();
  const [participant, events] = await Promise.all([
    db.participant.findUniqueOrThrow({ where: { id: participantId } }),
    db.event.findMany({
      where: { ...eventFilter(request), participant_id: participantId },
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

export async function bulkCreate(request: Request) {
  const data = await readBody(request, z.array(event).min(1).max(250));
  const events = await getDb().event.createManyAndReturn({ data });
  return json({ created: events.length, events }, 201);
}
