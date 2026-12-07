import { z } from "zod";
import { getDb } from "./db";
import { HttpError, json, readBody } from "./http";
import { extractProgramTopics } from "./openai";
import { calendar, lecturer, participant, program } from "./validation";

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

export async function handleResource(request: Request, collection: string, id?: string) {
  const db = getDb();
  switch (collection) {
    case "lecturers":
      return resource(request, id, lecturer, {
        list: () => db.lecturer.findMany({ orderBy: byCreation }),
        get: (id) => db.lecturer.findUniqueOrThrow({ where: { id } }),
        create: (data) => db.lecturer.create({ data }),
        update: (id, data) => db.lecturer.update({ where: { id }, data }),
        remove: (id) => db.lecturer.delete({ where: { id } }),
      });
    case "participants":
      return resource(request, id, participant, {
        list: () => db.participant.findMany({ orderBy: byCreation }),
        get: (id) => db.participant.findUniqueOrThrow({ where: { id } }),
        create: (data) => db.participant.create({ data }),
        update: (id, data) => db.participant.update({ where: { id }, data }),
        remove: (id) => db.participant.delete({ where: { id } }),
      });
    case "calendars":
      return resource(request, id, calendar, {
        list: () => db.calendar.findMany({ orderBy: byCreation }),
        get: (id) => db.calendar.findUniqueOrThrow({ where: { id } }),
        create: (data) => db.calendar.create({ data }),
        update: (id, data) => db.calendar.update({ where: { id }, data }),
        remove: (id) => db.calendar.delete({ where: { id } }),
      });
    case "programs":
      return resource(request, id, program, {
        list: () => db.program.findMany({ orderBy: byCreation }),
        get: (id) => db.program.findUniqueOrThrow({ where: { id } }),
        create: async ({ content_text, ...data }) => {
          const topics = await extractProgramTopics(content_text);
          return db.program.create({ data: {
            ...data, raw_content: content_text, topics,
            total_ue: topics.reduce((sum, topic) => sum + topic.suggested_ue, 0),
          } });
        },
        remove: (id) => db.program.delete({ where: { id } }),
      });
    default:
      throw new HttpError(404, "Route nicht gefunden");
  }
}

export async function toggleCalendar(id: string) {
  const result = await getDb().$queryRaw<{ is_active: boolean }[]>`
    UPDATE "calendars" SET "is_active" = NOT "is_active"
    WHERE "id" = ${id}::uuid RETURNING "is_active"
  `;
  if (!result[0]) throw new HttpError(404, "Kalender nicht gefunden");
  return json(result[0]);
}
