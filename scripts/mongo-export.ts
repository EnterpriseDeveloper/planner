import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { z } from "zod";
import { absence, availability, date, eventFields, id, programTopic } from "../src/server/validation.ts";

const uuid = id.transform((value) => value.toLowerCase());
const reference = z.preprocess((value) => value === "" ? null : value, uuid.nullish());
const createdAt = z.preprocess((value) => {
  if (value && typeof value === "object" && "$date" in value) {
    return typeof value.$date === "number" ? new Date(value.$date) : value.$date;
  }
  return value;
}, z.union([z.date(), z.iso.datetime({ offset: true }).transform((value) => new Date(value))]).optional());
const base = { id: uuid, created_at: createdAt };
const optionalString = z.string().nullish();
const localDay = z.preprocess((value) => value === "" ? null : value, date.nullish());

const people = {
  ...base, name: z.string(), notes: optionalString,
  color: z.string().nullish().transform((value) => value ?? undefined),
  availabilities: z.array(availability).nullish().transform((value) => value ?? []),
  unavailabilities: z.array(absence).nullish().transform((value) => value ?? []),
};

const schemas = {
  lecturers: z.object(people),
  participants: z.object({ ...people, program_start: localDay, program_end: localDay })
    .refine((item) => !item.program_start || !item.program_end || item.program_start <= item.program_end),
  calendars: z.object({
    ...base, name: z.string(), description: optionalString,
    color: people.color, participant_id: reference, is_active: z.boolean().default(true),
  }),
  programs: z.object({
    ...base, name: z.string(), description: optionalString, raw_content: optionalString,
    topics: z.array(programTopic).nullish().transform((value) => value ?? []),
    total_ue: z.int32().nonnegative().default(0),
  }),
  events: eventFields.extend({
    ...base, title: z.string(), topic: optionalString, notes: optionalString,
    participant_id: reference, lecturer_id: reference, calendar_id: reference,
  }).refine((item) => item.start_time < item.end_time, "The end must be after the start"),
};

export const collections = ["lecturers", "participants", "programs", "calendars", "events"] as const;

export type MongoExport = { [K in keyof typeof schemas]: z.output<(typeof schemas)[K]>[] };

function normalizeNumbers(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(normalizeNumbers);
  if (!value || typeof value !== "object") return value;
  const entries = Object.entries(value);
  const [key, number] = entries[0] ?? [];
  if (entries.length === 1 && ["$numberInt", "$numberLong", "$numberDouble"].includes(key) && typeof number === "string") {
    const parsed = Number(number);
    if (Number.isSafeInteger(parsed)) return parsed;
  }
  return Object.fromEntries(entries.map(([field, item]) => [field, normalizeNumbers(item)]));
}

async function readCollection<T>(file: string, schema: z.ZodType<T>): Promise<T[]> {
  const input = (await readFile(file, "utf8").catch(() => {
    throw new Error("Cannot read export file " + file);
  })).trim();
  if (!input) return [];
  let records: unknown[];
  try {
    records = input.startsWith("[") ? JSON.parse(input) : input.split(/\r?\n/)
      .filter((line) => line.trim()).map((line) => JSON.parse(line));
  } catch {
    throw new Error("Invalid JSON in " + file);
  }
  return records.map((record, index) => {
    const parsed = schema.safeParse(normalizeNumbers(record));
    if (parsed.success) return parsed.data;
    const issue = parsed.error.issues[0];
    throw new Error(file + " record " + (index + 1) + ": " + (issue?.path.join(".") || issue?.message));
  });
}

function checkLinks(data: MongoExport) {
  const ids = new Map<string, Set<string>>();
  const errors: string[] = [];
  for (const collection of collections) {
    const unique = new Set<string>();
    for (const record of data[collection]) {
      if (unique.has(record.id)) errors.push(collection + ": duplicate id " + record.id);
      unique.add(record.id);
    }
    ids.set(collection, unique);
  }

  function checkReference(recordId: string, field: string, referenceId: string | null | undefined, target: string) {
    if (referenceId && !ids.get(target)?.has(referenceId)) {
      errors.push(recordId + ": " + field + " references missing " + target + " UUID " + referenceId);
    }
  }

  for (const item of data.calendars) checkReference(item.id, "participant_id", item.participant_id, "participants");
  const bookings = new Map<string, MongoExport["events"]>();
  for (const item of data.events) {
    checkReference(item.id, "lecturer_id", item.lecturer_id, "lecturers");
    checkReference(item.id, "participant_id", item.participant_id, "participants");
    checkReference(item.id, "calendar_id", item.calendar_id, "calendars");
    for (const field of ["lecturer_id", "participant_id"] as const) {
      if (!item[field]) continue;
      const key = [field, item[field], item.date].join(":");
      const booked = bookings.get(key) ?? [];
      booked.push(item);
      bookings.set(key, booked);
    }
  }

  for (const booked of bookings.values()) {
    booked.sort((a, b) => a.start_time.localeCompare(b.start_time));
    let latest = booked[0];
    for (const item of booked.slice(1)) {
      if (latest.end_time > item.start_time) errors.push("Schedule overlap: " + latest.id + " / " + item.id);
      if (latest.end_time < item.end_time) latest = item;
    }
  }
  if (errors.length) {
    throw new Error(errors.slice(0, 40).join("\n") + (errors.length > 40 ? "\n" + errors.length + " errors in total." : ""));
  }
}

export async function loadMongoExport(directory: string): Promise<MongoExport> {
  const load = <T>(name: string, schema: z.ZodType<T>) => readCollection(join(directory, name + ".json"), schema);
  const [lecturers, participants, programs, calendars, events] = await Promise.all([
    load("lecturers", schemas.lecturers),
    load("participants", schemas.participants),
    load("programs", schemas.programs),
    load("calendars", schemas.calendars),
    load("events", schemas.events),
  ]);
  const data = { lecturers, participants, programs, calendars, events };
  checkLinks(data);
  return data;
}
