import { z } from "zod";
import { minimumPasswordLength } from "./password-policy.ts";

export const date = z.iso.date();
export const time = z.string().regex(/^(?:[01]\d|2[0-3]):[0-5]\d$/);
export const id = z.uuid().transform((value) => value.toLowerCase());
export const nullableId = z.preprocess((value) => value === "" ? null : value, id.nullish());
const optionalDate = z.preprocess((value) => value === "" ? null : value, date.nullish());
const name = z.string().trim().min(1).max(240);
const text = z.string().max(8000).nullish();
const color = z.string().regex(/^#[0-9a-f]{6}$/i).optional();

const hours = { start_time: time, end_time: time };

export const availability = z.object({
  ...hours,
  day_of_week: z.number().int().min(0).max(6),
}).refine((value) => value.start_time < value.end_time, "Ungültige Verfügbarkeit");

export const absence = z.object({
  ...hours,
  date: optionalDate,
  day_of_week: z.number().int().min(0).max(6).nullish(),
  reason: text,
}).refine((value) => value.start_time < value.end_time && (
  Boolean(value.date) !== (value.day_of_week != null)
), "Ungültige Abwesenheit");

export const email = z.email().max(254).transform((value) => value.toLowerCase());
export const password = z.string().min(minimumPasswordLength()).max(128);

export const lecturer = z.object({
  name, color, notes: text, unavailabilities: z.array(absence).max(500).optional(),
});

export const lecturerWithLogin = lecturer.extend({ email: z.preprocess((value) => value === "" ? null : value, email.nullish()), password: password.optional() });

export const participant = lecturer.extend({
  program_start: optionalDate,
  program_end: optionalDate,
}).refine((value) => !value.program_start || !value.program_end || value.program_start <= value.program_end,
  "Das Ende der Maßnahme liegt vor ihrem Beginn");

export const calendar = z.object({ name, description: text, color, participant_id: nullableId, is_active: z.boolean().optional() });
export const room = z.object({ name, description: text, color, capacity: z.number().int().positive().max(10000).nullish(), is_active: z.boolean().optional() });
export const location = z.object({ name, address: text, is_main: z.boolean().optional() });
export const partner = z.object({ name, email, password: password.optional(), location_id: id, is_active: z.boolean().optional() });

export const eventFields = z.object({
  ...hours,
  title: name,
  date,
  notes: text,
  topic: text,
  lecturer_id: nullableId,
  participant_id: nullableId,
  calendar_id: nullableId,
  room_id: nullableId,
});

export const event = eventFields.refine((value) => value.start_time < value.end_time,
  "Das Terminende muss nach dem Beginn liegen");

export const programTopic = z.object({
  title: z.string().trim().min(1).max(240),
  description: text,
  suggested_ue: z.number().int().min(1).max(500),
  order: z.number().int().nonnegative(),
});

export const program = z.object({
  name,
  description: text,
  content_text: z.string().max(30_000).nullish(),
});

export const schedule = z.object({
  participant_id: id,
  lecturer_id: nullableId,
  program_id: nullableId,
  calendar_id: nullableId,
  room_id: nullableId,
  earliest_start: time.nullish(),
  latest_end: time.nullish(),
  time_restriction_start: time.nullish(),
  time_restriction_end: time.nullish(),
  lecturer_ids: z.array(id).max(25).optional(),
  duration_minutes: z.number().int().min(1).max(480).default(60),
  sessions_count: z.number().int().min(1).max(250).default(1),
  start_date: date,
  end_date: date,
  curriculum_text: z.string().max(30_000).nullish(),
  approved_ue: z.number().int().positive().max(2500).nullish(),
}).transform(({ time_restriction_start, time_restriction_end, ...value }) => ({
  ...value,
  earliest_start: value.earliest_start ?? time_restriction_start ?? undefined,
  latest_end: value.latest_end ?? time_restriction_end ?? undefined,
  approved_ue: value.approved_ue ?? undefined,
})).refine((value) => {
  if (value.earliest_start && value.latest_end && value.earliest_start >= value.latest_end) return false;
  if (value.lecturer_id && value.lecturer_ids?.length) return false;
  const days = (Date.parse(value.end_date) - Date.parse(value.start_date)) / 86_400_000;
  return days >= 0 && days <= 366;
}, "Ungültiger Zeitraum oder Dozentenauswahl");
