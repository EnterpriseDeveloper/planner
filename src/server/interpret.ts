import { z } from "zod";
import type { Scope } from "./access";
import { eventLinks } from "./events";
import { getDb } from "./db";
import { json, readBody } from "./http";
import { askOpenAI } from "./openai";
import { date, nullableId, time } from "./validation";

const command = z.object({
  message: z.string().trim().min(1).max(2000),
  participant_id: nullableId, lecturer_id: nullableId, calendar_id: nullableId, room_id: nullableId,
});
const answer = z.object({
  summary: z.string().max(500),
  participant: z.number().int().nonnegative().nullish(),
  lecturer: z.number().int().nonnegative().nullish(),
  calendar: z.number().int().nonnegative().nullish(),
  room: z.number().int().nonnegative().nullish(),
  sessions_count: z.number().int().min(1).max(250),
  duration_minutes: z.number().int().min(1).max(480),
  start_date: date, end_date: date,
  earliest_start: time.nullish(), latest_end: time.nullish(),
}).refine((value) => {
  const days = (Date.parse(value.end_date) - Date.parse(value.start_date)) / 86_400_000;
  return days >= 0 && days <= 366 &&
    (!value.earliest_start || !value.latest_end || value.earliest_start < value.latest_end);
});

export async function interpretCommand(request: Request, scope: Scope) {
  const { message, ...selected } = await readBody(request, command);
  if (!process.env.OPENAI_API_KEY) return json({
    understood: false, error_message: "Für Freitextbefehle ist kein KI-Schlüssel eingerichtet.",
  });
  const db = getDb();
  if (Object.values(selected).some(Boolean)) scope = { location_id: (await eventLinks(db, scope, selected)).location_id };
  const lookup = (name: string) => ({
    ...scope, name: { contains: name, mode: "insensitive" as const },
  });
  const words = message.match(/[\p{L}\p{N}][\p{L}\p{N}-]+/gu)?.slice(0, 30) ?? [];
  const query = { where: { OR: words.map(lookup) }, select: { id: true, name: true }, take: 30,
    orderBy: [{ name: "asc" as const }, { id: "asc" as const }] };
  const [participant, lecturer, calendar, room] = await Promise.all([
    db.participant.findMany(query),
    db.lecturer.findMany(query),
    db.calendar.findMany(query),
    db.room.findMany(query),
  ]);
  const names = [participant, lecturer, calendar, room].map((entries) => entries.map(({ name }, index) => ({ index, name })));
  const day = new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Berlin" }).format(new Date());
  const raw = await askOpenAI(
    "Interpretiere den deutschen Terminplanungsbefehl. Gib ein JSON-Objekt mit summary, sessions_count, duration_minutes, start_date und end_date (YYYY-MM-DD) zurück. Optional earliest_start und latest_end (HH:MM), participant, lecturer, calendar und room als Indizes aus den jeweiligen Listen. Verwende nur genannte Namen. Eine UE sind 45 Minuten, Standard sind 2 UE und vier Wochen ab Start. Vormittags ist 09:00 bis 12:00, nachmittags 13:00 bis 18:00. Wenn der Auftrag unverständlich ist, gib ein leeres Objekt zurück.",
    { message, today: day, participants: names[0], lecturers: names[1], calendars: names[2], rooms: names[3] },
  );
  const parsed = answer.safeParse(raw);
  if (!parsed.success) return json({ understood: false, error_message: "Der Befehl konnte nicht interpretiert werden." });
  const result = parsed.data;
  const field = (index: number | null | undefined, values: typeof participant) => index == null ? undefined : values[index]?.id;
  const data = {
    participant_id: field(result.participant, participant) ?? selected.participant_id,
    lecturer_id: field(result.lecturer, lecturer) ?? selected.lecturer_id,
    calendar_id: field(result.calendar, calendar) ?? selected.calendar_id,
    room_id: field(result.room, room) ?? selected.room_id,
    sessions_count: result.sessions_count, duration_minutes: result.duration_minutes,
    start_date: result.start_date, end_date: result.end_date,
    earliest_start: result.earliest_start ?? undefined, latest_end: result.latest_end ?? undefined,
  };
  await eventLinks(db, scope, data);
  return json({
    understood: true, summary: result.summary, ...data,
    ue_per_session: data.duration_minutes / 45,
    time_restriction_start: data.earliest_start ?? null,
    time_restriction_end: data.latest_end ?? null,
  });
}
