import { z } from "zod";
import { hashPassword } from "better-auth/crypto";
import { defaultLocation, sameLocation, type Scope } from "./access";
import { writeCredential } from "./staff";
import type { Prisma } from "../generated/prisma/client";
import { getDb } from "./db";
import { HttpError, json, readBody } from "./http";
import { extractProgramTopics } from "./openai";
import { calendar, date, id as recordId, lecturerWithLogin, location, participant, program, room } from "./validation";

const byCreation = { created_at: "asc" } as const;

async function resource<T, Entity>(
  request: Request,
  id: string | undefined,
  schema: z.ZodType<T>,
  operations: {
    list(): Promise<Entity[]>;
    get(id: string): Promise<Entity>;
    create(data: T): Promise<Entity>;
    update?(id: string, data: T): Promise<Entity>;
    remove(id: string): Promise<Entity>;
  },
) {
  if (request.method === "GET") return json(id ? await operations.get(id) : await operations.list());
  if (request.method === "POST" && !id) {
    return json(await operations.create(await readBody(request, schema)), 201);
  }
  if (request.method === "PUT" && id && operations.update) {
    return json(await operations.update(id, await readBody(request, schema)));
  }
  if (request.method === "DELETE" && id) {
    await operations.remove(id);
    return json({ message: "Eintrag gelöscht" });
  }
  throw new HttpError(405, "Methode nicht erlaubt");
}

const lecturerLogin = { user: { select: { id: true, email: true } } } as const;

export async function handleResource(request: Request, scope: Scope, collection: string, id?: string) {
  const db = getDb();
  const list = { where: scope, orderBy: byCreation };
  const where = (id: string) => ({ id, ...scope });
  switch (collection) {
    case "lecturers": {
      async function save({ email, password, ...data }: z.infer<typeof lecturerWithLogin>, id?: string) {
        const hash = password ? await hashPassword(password) : undefined;
        const location_id = id ? undefined : await defaultLocation(scope);
        return db.$transaction(async (tx) => {
          const entry = id
            ? await tx.lecturer.update({ where: where(id), data, include: lecturerLogin })
            : await tx.lecturer.create({ data: { ...data, location_id }, include: lecturerLogin });
          if (email === null && entry.user && !hash) {
            await tx.user.delete({ where: { id: entry.user.id, role: "lecturer" } });
            entry.user = null;
          }
          const credentialEmail = email === undefined ? entry.user?.email : email;
          if (hash && !credentialEmail) throw new HttpError(422, "Eine E-Mail-Adresse ist erforderlich.");
          if (credentialEmail) {
            const user = await writeCredential(tx, {
              email: credentialEmail, name: entry.name, role: "lecturer", lecturer_id: entry.id,
            }, hash, entry.user?.id);
            entry.user = { id: user.id, email: user.email };
          }
          return entry;
        });
      }
      return resource(request, id, lecturerWithLogin, {
        list: () => db.lecturer.findMany({ ...list, include: lecturerLogin }),
        get: (id) => db.lecturer.findUniqueOrThrow({ where: where(id), include: lecturerLogin }),
        create: save,
        update: (id, data) => save(data, id),
        remove: (id) => db.lecturer.delete({ where: where(id), include: lecturerLogin }),
      });
    }
    case "participants":
      return resource(request, id, participant, {
        list: () => db.participant.findMany(list),
        get: (id) => db.participant.findUniqueOrThrow({ where: where(id) }),
        create: async (data) => db.participant.create({ data: { ...data, location_id: await defaultLocation(scope) } }),
        update: (id, data) => db.participant.update({ where: where(id), data }),
        remove: (id) => db.participant.delete({ where: where(id) }),
      });
    case "calendars": {
      async function calendarLocation(data: z.infer<typeof calendar>, scope: Scope) {
        const participant = data.participant_id
          ? await db.participant.findUniqueOrThrow({ where: { id: data.participant_id, ...scope } }) : null;
        return sameLocation(scope, participant ? [participant] : []);
      }
      return resource(request, id, calendar, {
        list: () => db.calendar.findMany(list),
        get: (id) => db.calendar.findUniqueOrThrow({ where: where(id) }),
        create: async (data) => db.calendar.create({ data: { ...data, location_id: await calendarLocation(data, scope) } }),
        update: async (id, data) => {
          const current = await db.calendar.findUniqueOrThrow({ where: where(id) });
          await calendarLocation(data, { location_id: current.location_id });
          return db.calendar.update({ where: where(id), data });
        },
        remove: (id) => db.calendar.delete({ where: where(id) }),
      });
    }
    case "programs": {
      async function topicsFor(content_text: string | null | undefined) {
        const topics = await extractProgramTopics(content_text);
        return { raw_content: content_text, topics, total_ue: topics.reduce((sum, topic) => sum + topic.suggested_ue, 0) };
      }
      return resource(request, id, program, {
        list: () => db.program.findMany(list),
        get: (id) => db.program.findUniqueOrThrow({ where: where(id) }),
        create: async ({ content_text, ...data }) => db.program.create({ data: {
          ...data, location_id: await defaultLocation(scope), ...await topicsFor(content_text),
        } }),
        update: async (id, { content_text, ...data }) => {
          const current = await db.program.findUniqueOrThrow({ where: where(id) });
          return db.program.update({ where: where(id), data: {
            ...data, ...(content_text !== undefined && content_text !== current.raw_content ? await topicsFor(content_text) : {}),
          } });
        },
        remove: (id) => db.program.delete({ where: where(id) }),
      });
    }
    case "rooms":
      return resource(request, id, room, {
        list: () => db.room.findMany(list),
        get: (id) => db.room.findUniqueOrThrow({ where: where(id) }),
        create: async (data) => db.room.create({ data: { ...data, location_id: await defaultLocation(scope) } }),
        update: (id, data) => db.room.update({ where: where(id), data }),
        remove: (id) => db.room.delete({ where: where(id) }),
      });
    default:
      throw new HttpError(404, "Route nicht gefunden");
  }
}

export async function toggleCalendar(scope: Scope, id: string) {
  const result = await getDb().$queryRaw<{ is_active: boolean }[]>`
    UPDATE "calendars" SET "is_active" = NOT "is_active"
    WHERE "id" = ${id}::uuid
      AND (${scope.location_id === undefined} OR "location_id" IS NOT DISTINCT FROM ${scope.location_id ?? null}::uuid)
    RETURNING "is_active"
  `;
  if (!result[0]) throw new HttpError(404, "Kalender nicht gefunden");
  return json(result[0]);
}

export async function handleLocations(request: Request, id?: string, onlyLocation?: string) {
  const db = getDb();
  async function save(data: z.infer<typeof location>, id?: string) {
    return db.$transaction(async (tx) => {
      if (data.is_main) await tx.location.updateMany({ where: { is_main: true }, data: { is_main: false } });
      return id ? tx.location.update({ where: { id }, data }) : tx.location.create({ data });
    });
  }
  return resource(request, id, location, {
    list: () => db.location.findMany({ where: { id: onlyLocation }, orderBy: [{ is_main: "desc" }, { name: "asc" }] }),
    get: (id) => {
      if (onlyLocation && id !== onlyLocation) throw new HttpError(404, "Standort nicht gefunden.");
      return db.location.findUniqueOrThrow({ where: { id } });
    },
    create: save,
    update: (id, data) => save(data, id),
    remove: async (id) => {
      try {
        return await db.location.delete({ where: { id } });
      } catch (error) {
        if (error && typeof error === "object" && "code" in error && error.code === "P2003") {
          throw new HttpError(409, "Der Standort enthält noch verknüpfte Einträge.");
        }
        throw error;
      }
    },
  });
}

export async function migrateLegacy() {
  const update = { isolationLevel: "Serializable" } satisfies { isolationLevel: Prisma.TransactionIsolationLevel };
  const migrated = await getDb().$transaction(async (tx) => {
    const main = await tx.location.findFirst({ where: { is_main: true } }) ??
      await tx.location.create({ data: { name: "BAK Zentrale-Kiel", is_main: true } });
    const args = { where: { location_id: null }, data: { location_id: main.id } };
    // Sequential statements also make counts independent of PostgreSQL connection pooling.
    const lecturers = await tx.lecturer.updateMany(args);
    const participants = await tx.participant.updateMany(args);
    const calendars = await tx.calendar.updateMany(args);
    const rooms = await tx.room.updateMany(args);
    const programs = await tx.program.updateMany(args);
    const events = await tx.event.updateMany(args);
    return lecturers.count + participants.count + calendars.count + rooms.count + programs.count + events.count;
  }, update);
  return json({ migrated });
}

const copyOptions = z.object({
  source_calendar_id: recordId.nullish(),
  target_calendar_id: recordId,
  start_date: date.nullish(),
  end_date: date.nullish(),
  include_participant: z.boolean().default(false),
  include_lecturer: z.boolean().default(false),
  include_room: z.boolean().default(false),
  offset_days: z.number().int().min(-366).max(366).default(0),
}).refine((value) => !value.start_date || !value.end_date || value.start_date <= value.end_date,
  "Ungültiger Zeitraum");

export async function copyCalendar(request: Request, scope: Scope) {
  const options = await readBody(request, copyOptions);
  if (options.source_calendar_id === options.target_calendar_id) {
    throw new HttpError(422, "Quell- und Zielkalender müssen verschieden sein.");
  }
  const result = await getDb().$transaction(async (tx) => {
    const target = await tx.calendar.findUniqueOrThrow({ where: { id: options.target_calendar_id, ...scope } });
    // Serialize copy requests for the same target so a retry sees the previous copy.
    await tx.$queryRaw`SELECT "id" FROM "calendars" WHERE "id" = ${target.id}::uuid FOR UPDATE`;
    const location_id = target.location_id;
    if (options.source_calendar_id) {
      await tx.calendar.findUniqueOrThrow({ where: { id: options.source_calendar_id, location_id } });
    }
    const fields = {
      title: true, topic: true, notes: true, date: true, start_time: true, end_time: true,
      participant_id: true, lecturer_id: true, room_id: true,
    } as const;
    const events = await tx.event.findMany({ where: {
      location_id,
      calendar_id: options.source_calendar_id ?? undefined,
      OR: [{ calendar_id: null }, { calendar_id: { not: target.id } }],
      date: { gte: options.start_date ?? undefined, lte: options.end_date ?? undefined },
    }, take: 1001, select: fields });
    if (events.length > 1000) throw new HttpError(422, "Bitte einen kürzeren Zeitraum auswählen.");
    const rows = events.map((event) => {
      const shifted = new Date(event.date + "T00:00:00Z");
      shifted.setUTCDate(shifted.getUTCDate() + options.offset_days);
      return {
        ...event, date: date.parse(shifted.toISOString().split("T")[0]), location_id, calendar_id: target.id,
        participant_id: options.include_participant ? event.participant_id : null,
        lecturer_id: options.include_lecturer ? event.lecturer_id : null,
        room_id: options.include_room ? event.room_id : null,
      };
    });
    const existing = await tx.event.findMany({
      where: { calendar_id: target.id, date: { in: [...new Set(rows.map((row) => row.date))] } }, select: fields,
    });
    function copyKey(row: typeof existing[number]) {
      return JSON.stringify([
        row.date, row.start_time, row.end_time, row.title, row.topic, row.notes,
        row.participant_id, row.lecturer_id, row.room_id,
      ]);
    }
    const seen = new Set(existing.map(copyKey));
    const remaining = rows.filter((row) => {
      const key = copyKey(row);
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    });
    const { count } = await tx.event.createMany({ data: remaining });
    return { copied: count };
  });
  return json(result);
}
