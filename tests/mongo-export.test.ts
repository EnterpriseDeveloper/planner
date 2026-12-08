import assert from "node:assert/strict";
import { test } from "node:test";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { loadMongoExport } from "../scripts/mongo-export.ts";

const lecturerId = "f302b57b-2e0d-4c8f-a821-b8c086eb30f1";
const participantId = "5e11c163-9128-439b-82a9-428eca2f1eab";
const firstId = "0b4dac6e-53d7-4630-9e83-be63be6dd90b";
const secondId = "3b18dca3-11b0-4356-a1ea-6e8f5781414f";
const calendarId = "62797b98-5ecf-44bf-b603-aa510448cc3f";

async function withExport(events: object[], compare: (directory: string) => Promise<void>) {
  const directory = await mkdtemp(join(tmpdir(), "calendar-export-"));
  const documents = {
    lecturers: [{ _id: { $oid: "53a38f0d95cafc9764d908ac" }, id: lecturerId.toUpperCase(), name: "Dozent",
      created_at: { $date: { $numberLong: "1704067200000" } }, availabilities: [
        { day_of_week: { $numberInt: "2" }, start_time: "08:30", end_time: "14:00" },
      ] }],
    participants: [{ id: participantId, name: "Teilnehmer" }],
    calendars: [{ id: calendarId, name: "Kalender", participant_id: participantId, is_active: false }],
    programs: [],
    events,
  };
  try {
    await Promise.all(Object.entries(documents).map(([name, records]) =>
      writeFile(join(directory, name + ".json"),
        name === "events" ? records.map((record) => JSON.stringify(record)).join("\n") : JSON.stringify(records)),
    ));
    await compare(directory);
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
}

const event = {
  id: firstId, title: "Beratung", date: "2030-12-02", start_time: "10:00", end_time: "11:00",
  lecturer_id: lecturerId, participant_id: participantId, calendar_id: calendarId,
};

test("reads Mongo JSON arrays and NDJSON, preserving UUIDs, timestamps, state and working hours", async () => {
  await withExport([event, { ...event, id: secondId, start_time: "11:00", end_time: "12:00" }], async (directory) => {
    const data = await loadMongoExport(directory);
    assert.equal(data.lecturers[0].id, lecturerId);
    assert.equal(data.lecturers[0].created_at?.toISOString(), "2024-01-01T00:00:00.000Z");
    assert.equal(data.lecturers[0].availabilities[0].day_of_week, 2);
    assert.equal(data.calendars[0].is_active, false);
    assert.deepEqual(data.events.map(({ id }) => id), [firstId, secondId]);
  });
});

test("rejects orphaned references and overlaps before touching PostgreSQL", async () => {
  await withExport([event, { ...event, id: secondId, start_time: "10:30", participant_id: firstId }], async (directory) => {
    await assert.rejects(loadMongoExport(directory), (error: Error) =>
      error.message.includes("missing participants") && error.message.includes("overlap"));
  });
});

test("imports locations and room assignments and rejects mismatched sites", async () => {
  const locationId = "199c68df-8924-4ca1-86fe-3f9117b6f21c";
  const roomId = "7e3fd5fa-7fc8-4451-b4c7-ea69335e130f";
  const { lecturer_id, calendar_id, participant_id, ...appointment } = event;
  const otherId = "8f356e2a-a822-4524-93b1-42b471b7867a";
  await withExport([{ ...appointment, room_id: roomId }, { ...appointment,
    id: secondId, date: "2030-12-03", location_id: locationId, room_id: roomId }], async (directory) => {
    await writeFile(join(directory, "locations.json"), JSON.stringify([
      { id: locationId, name: "Kiel", is_main: true }, { id: otherId, name: "Anderer Standort" },
    ]));
    const room = { id: roomId, name: "Raum 1", location_id: locationId };
    await writeFile(join(directory, "rooms.json"), JSON.stringify([room]));
    const data = await loadMongoExport(directory);
    assert.equal(data.locations[0].is_main, true);
    assert.equal(data.events[0].room_id, roomId);
    assert.equal(data.events[0].location_id, locationId);
    await writeFile(join(directory, "rooms.json"), JSON.stringify([{ ...room, location_id: otherId }]));
    await assert.rejects(loadMongoExport(directory), /room_id references a record at a different location/);
  });
});
