import assert from "node:assert/strict";
import { test } from "node:test";

const baseUrl = process.env.CALENDAR_TEST_URL;
const email = process.env.CALENDAR_TEST_EMAIL;
const password = process.env.CALENDAR_TEST_PASSWORD;

test("calendar CRUD, conflicts, history, suggestions and exports", {
  skip: !(baseUrl && email && password) && "Set CALENDAR_TEST_URL and test staff credentials",
}, async () => {
  const signIn = await fetch(baseUrl + "/api/auth/sign-in/email", {
    method: "POST",
    headers: { "Content-Type": "application/json", origin: baseUrl! },
    body: JSON.stringify({ email, password }),
  });
  assert.equal(signIn.status, 200, await signIn.clone().text());
  const cookie = signIn.headers.getSetCookie().find((item) => item.includes("session_token="))?.split(";")[0];
  assert.ok(cookie);

  const cleanup: [string, string][] = [];
  async function request(path: string, method = "GET", data?: unknown) {
    return fetch(baseUrl + "/api/" + path, {
      method,
      headers: { "Content-Type": "application/json", origin: baseUrl!, cookie: cookie! },
      ...(data === undefined ? {} : { body: JSON.stringify(data) }),
    });
  }
  async function create(path: string, data: unknown) {
    const response = await request(path, "POST", data);
    assert.equal(response.status, 201, await response.clone().text());
    const item = await response.json();
    cleanup.unshift([path, item.id]);
    return item;
  }

  try {
    const date = "2030-12-02";
    const participant = await create("participants", {
      name: "Test-Teilnehmer", unavailabilities: [{ day_of_week: 0, start_time: "09:30", end_time: "10:15" }],
    });
    const lecturer = await create("lecturers", { name: "Test-Dozent" });
    const calendar = await create("calendars", { name: "Test-Kalender" });
    const appointment = {
      title: "Test-Termin", date, start_time: "10:30", end_time: "11:15",
      calendar_id: calendar.id, lecturer_id: lecturer.id, participant_id: participant.id,
    };
    const event = await create("events", appointment);

    const collision = { ...appointment, start_time: "11:00", end_time: "11:45" };
    const adjacent = { ...appointment, start_time: "11:15", end_time: "12:00" };
    const conflict = await request("events", "POST", collision);
    assert.equal(conflict.status, 409, await conflict.text());
    const batch = await request("ai/bulk-create-events", "POST", [adjacent, collision]);
    assert.equal(batch.status, 409, await batch.text());

    const invalid = await request("events/" + event.id, "PUT", { end_time: "10:00" });
    assert.equal(invalid.status, 422, await invalid.text());
    const updated = await request("events/" + event.id, "PUT", { calendar_id: "" });
    assert.equal(updated.status, 200, await updated.clone().text());
    assert.equal((await updated.json()).calendar_id, null);

    const history = await request("participants/" + participant.id + "/events");
    assert.equal(history.status, 200);
    assert.deepEqual((await history.json()).statistics, {
      total_events: 1, total_minutes: 45, total_ue: 1,
    });
    const suggestions = await request("ai/schedule-suggestions", "POST", {
      participant_id: participant.id, lecturer_id: lecturer.id,
      start_date: date, end_date: date, duration_minutes: 45, sessions_count: 1,
    });
    assert.equal(suggestions.status, 200, await suggestions.clone().text());
    assert.equal((await suggestions.json()).suggestions[0].start_time, "12:00");

    for (const [format, header] of [["pdf", "%PDF"], ["excel", "PK"]]) {
      const file = await request("export/" + format + "?participant_id=" + participant.id);
      assert.equal(file.status, 200, await file.clone().text());
      assert.equal(Buffer.from(await file.arrayBuffer()).subarray(0, header.length).toString(), header);
    }
  } finally {
    for (const [path, id] of cleanup) await request(path + "/" + id, "DELETE");
    await request("auth/sign-out", "POST", {});
  }
});
