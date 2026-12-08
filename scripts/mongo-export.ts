import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { z } from "zod";
import { absence, availability, date, eventFields, id, programTopic } from "../src/server/validation.ts";

const reference = z.preprocess((value) => value === "" ? null : value, id.nullish());
const createdAt = z.preprocess((value) => {
  if (value && typeof value === "object" && "$date" in value) {
    return typeof value.$date === "number" ? new Date(value.$date) : value.$date;
  }
  return value;
}, z.union([z.date(), z.iso.datetime({ offset: true }).transform((value) => new Date(value))]).optional());
const base = { id, created_at: createdAt };
const scoped = { ...base, location_id: reference };
const optionalString = z.string().nullish();
const localDay = z.preprocess((value) => value === "" ? null : value, date.nullish());

const people = {
  ...scoped, name: z.string(), notes: optionalString,
  color: z.string().nullish().transform((value) => value ?? undefined),
  availabilities: z.array(availability).nullish().transform((value) => value ?? []),
  unavailabilities: z.array(absence).nullish().transform((value) => value ?? []),
};

const schemas = {
  locations: z.object({ ...base, name: z.string(), address: optionalString, is_main: z.boolean().default(false) }),
  rooms: z.object({
    ...scoped, name: z.string(), description: optionalString, capacity: z.int32().positive().nullish(),
    color: people.color, is_active: z.boolean().default(true),
  }),
  lecturers: z.object(people),
  participants: z.object({ ...people, program_start: localDay, program_end: localDay })
    .refine((item) => !item.program_start || !item.program_end || item.program_start <= item.program_end),
  calendars: z.object({
    ...scoped, name: z.string(), description: optionalString,
    color: people.color, participant_id: reference, is_active: z.boolean().default(true),
  }),
  programs: z.object({
    ...scoped, name: z.string(), description: optionalString, raw_content: optionalString,
    topics: z.array(programTopic).nullish().transform((value) => value ?? []),
    total_ue: z.int32().nonnegative().default(0),
  }),
  events: eventFields.extend({
    ...scoped, title: z.string(), topic: optionalString, notes: optionalString,
    participant_id: reference, lecturer_id: reference, calendar_id: reference, room_id: reference,
  }).refine((item) => item.start_time < item.end_time, "The end must be after the start"),
};

export const collections = ["locations", "lecturers", "participants", "programs", "calendars", "rooms", "events"] as const;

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

async function readCollection<T>(file: string, schema: z.ZodType<T>, optional = false): Promise<T[]> {
  const input = (await readFile(file, "utf8").catch((error: NodeJS.ErrnoException) => {
    if (optional && error.code === "ENOENT") return "";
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

type ScopedRecord = { id: string; location_id?: string | null };
type ScopedCollection = Exclude<keyof MongoExport, "locations">;

function checkLinks(data: MongoExport) {
  const ids = new Map<string, Map<string, ScopedRecord>>();
  const errors: string[] = [];
  for (const collection of collections) {
    const unique = new Map<string, ScopedRecord>();
    for (const record of data[collection]) {
      if (unique.has(record.id)) errors.push(collection + ": duplicate id " + record.id);
      unique.set(record.id, record);
    }
    ids.set(collection, unique);
  }

  if (data.locations.filter((location) => location.is_main).length > 1) {
    errors.push("Only one location can be the main location.");
  }
  for (const [collection, records] of ids) {
    if (collection === "locations") continue;
    for (const item of records.values()) {
      if (item.location_id && !ids.get("locations")?.has(item.location_id)) {
        errors.push(item.id + ": location_id references missing locations UUID " + item.location_id);
      }
    }
  }

  const links: { record: ScopedRecord; field: string; linked: ScopedRecord }[] = [];
  const neighbors = new Map<ScopedRecord, ScopedRecord[]>();
  function connect(record: ScopedRecord, field: string, referenceId: string | null | undefined, target: ScopedCollection) {
    if (!referenceId) return;
    const linked = ids.get(target)?.get(referenceId);
    if (!linked) {
      errors.push(record.id + ": " + field + " references missing " + target + " UUID " + referenceId);
      return;
    }
    links.push({ record, field, linked });
    for (const [source, peer] of [[record, linked], [linked, record]]) {
      const current = neighbors.get(source);
      if (current) current.push(peer);
      else neighbors.set(source, [peer]);
    }
  }

  for (const item of data.calendars) connect(item, "participant_id", item.participant_id, "participants");
  const bookings = new Map<string, MongoExport["events"]>();
  for (const item of data.events) {
    connect(item, "lecturer_id", item.lecturer_id, "lecturers");
    connect(item, "participant_id", item.participant_id, "participants");
    connect(item, "calendar_id", item.calendar_id, "calendars");
    connect(item, "room_id", item.room_id, "rooms");
    for (const field of ["lecturer_id", "participant_id", "room_id"] as const) {
      if (!item[field]) continue;
      const key = [field, item[field], item.date].join(":");
      const booked = bookings.get(key) ?? [];
      booked.push(item);
      bookings.set(key, booked);
    }
  }

  // Legacy series/copy routes sometimes omitted location_id. Recover it when
  // all linked records agree. Never move a record that already has a location.
  const visited = new Set<ScopedRecord>();
  for (const root of neighbors.keys()) {
    if (visited.has(root)) continue;
    const connected = [root];
    visited.add(root);
    for (let index = 0; index < connected.length; index++) {
      for (const peer of neighbors.get(connected[index]) ?? []) {
        if (visited.has(peer)) continue;
        visited.add(peer);
        connected.push(peer);
      }
    }
    const explicit = new Set(connected.flatMap((item) => item.location_id ? [item.location_id] : []));
    if (explicit.size === 1) {
      const [location_id] = explicit;
      for (const item of connected) item.location_id ??= location_id;
    }
  }
  for (const { record, field, linked } of links) {
    if ((record.location_id ?? null) !== (linked.location_id ?? null)) {
      errors.push(record.id + ": " + field + " references a record at a different location");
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
  const load = <T>(name: string, schema: z.ZodType<T>, optional = false) => readCollection(join(directory, name + ".json"), schema, optional);
  const [locations, rooms, lecturers, participants, programs, calendars, events] = await Promise.all([
    load("locations", schemas.locations, true),
    load("rooms", schemas.rooms, true),
    load("lecturers", schemas.lecturers),
    load("participants", schemas.participants),
    load("programs", schemas.programs),
    load("calendars", schemas.calendars),
    load("events", schemas.events),
  ]);
  const data = { locations, rooms, lecturers, participants, programs, calendars, events };
  checkLinks(data);
  return data;
}
