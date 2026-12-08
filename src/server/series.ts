import { z } from "zod";
import type { Scope } from "./access";
import { getDb } from "./db";
import { bulkCreate, eventLinks } from "./events";
import { HttpError, json, readBody } from "./http";
import { clock, toMinutes } from "./scheduling";
import { absence, availability, date, eventFields, id, time } from "./validation";

const series = eventFields.omit({ date: true, start_time: true, end_time: true }).extend({
  participant_id: id,
  title: eventFields.shape.title.default("Termin"),
  start_date: date,
  end_date: date,
  ue_count: z.number().positive().max(10).refine((value) => Number.isInteger(value * 45)).default(2),
  day_times: z.partialRecord(z.enum(["0", "1", "2", "3", "4", "5", "6"]), time),
}).refine((value) => {
  const days = (Date.parse(value.end_date) - Date.parse(value.start_date)) / 86_400_000;
  return days >= 0 && days < 250 && Object.keys(value.day_times).length > 0;
}, "Bitte Wochentage und einen Zeitraum von höchstens 250 Tagen auswählen.");

type Person = { availabilities: unknown; unavailabilities: unknown };
type SeriesParticipant = Person & { program_start: string | null; program_end: string | null };
type AppointmentTime = { date: string; start_time: string; end_time: string | null };

function availabilityConflicts(appointment: AppointmentTime, participant: SeriesParticipant, lecturer?: Person | null) {
  const { date, start_time, end_time } = appointment;
  if (!end_time) return ["Der Termin endet nach dem Tagesende."];
  const weekday = (new Date(date + "T00:00:00Z").getUTCDay() + 6) % 7;
  function unavailable(person: Person) {
    const exceptions = z.array(absence).safeParse(person.unavailabilities).data ?? [];
    const working = z.array(availability).safeParse(person.availabilities).data ?? [];
    return exceptions.some((entry) => (entry.date ? entry.date === date : entry.day_of_week === weekday) &&
      start_time < entry.end_time && end_time! > entry.start_time) ||
      (working.length > 0 && !working.some((entry) => entry.day_of_week === weekday &&
        start_time >= entry.start_time && end_time! <= entry.end_time));
  }
  const reasons = [];
  if (unavailable(participant)) reasons.push("Teilnehmer ist nicht verfügbar.");
  if (lecturer && unavailable(lecturer)) reasons.push("Dozent ist nicht verfügbar.");
  if ((participant.program_start && date < participant.program_start) ||
      (participant.program_end && date > participant.program_end)) {
    reasons.push("Termin liegt außerhalb der Maßnahme.");
  }
  return reasons;
}

export async function previewSeries(request: Request, scope: Scope) {
  const { start_date, end_date, ue_count, day_times, ...data } = await readBody(request, series);
  const db = getDb();
  const { participant, lecturer, room, location_id } = await eventLinks(db, scope, data);
  if (!participant) throw new HttpError(422, "Teilnehmer erforderlich.");
  const existing = await db.event.findMany({ where: {
    location_id, date: { gte: start_date, lte: end_date },
    OR: [
      { participant_id: data.participant_id },
      ...(lecturer ? [{ lecturer_id: lecturer.id }] : []),
      ...(room ? [{ room_id: room.id }] : []),
    ],
  } });
  const generated_events = [];
  const conflicts = [];
  const end = new Date(end_date + "T00:00:00Z");
  for (const day = new Date(start_date + "T00:00:00Z"); day <= end; day.setUTCDate(day.getUTCDate() + 1)) {
    const weekday = (day.getUTCDay() + 6) % 7;
    const start_time = day_times[weekday.toString() as keyof typeof day_times];
    if (!start_time) continue;
    const date = day.toISOString().slice(0, 10);
    const finish = toMinutes(start_time) + ue_count * 45;
    const end_time = finish < 1440 ? clock(finish) : null;
    const busy = existing.filter((item) => item.date === date &&
      start_time < item.end_time && finish > toMinutes(item.start_time));
    const entry = {
      ...data, date, start_time, end_time, ue_count,
      participant_name: participant.name, lecturer_name: lecturer?.name ?? null,
    };
    const conflict_reasons = availabilityConflicts(entry, participant, lecturer);
    if (busy.some((item) => item.participant_id === data.participant_id)) conflict_reasons.push("Teilnehmer hat bereits einen Termin.");
    if (lecturer && busy.some((item) => item.lecturer_id === lecturer.id)) conflict_reasons.push("Dozent hat bereits einen Termin.");
    if (room && busy.some((item) => item.room_id === room.id)) conflict_reasons.push("Raum ist bereits belegt.");
    if (conflict_reasons.length) conflicts.push({ ...entry, conflict_reasons });
    else generated_events.push(entry);
  }
  return json({ generated_events, conflicts, total_generated: generated_events.length, total_conflicts: conflicts.length });
}

export function saveSeries(request: Request, scope: Scope) {
  return bulkCreate(request, scope, (item, { participant, lecturer }) => {
    if (!participant) throw new HttpError(422, "Teilnehmer erforderlich.");
    const conflicts = availabilityConflicts(item, participant, lecturer);
    if (conflicts.length) throw new HttpError(409, item.date + " · " + conflicts.join(" "));
  });
}
