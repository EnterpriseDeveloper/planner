import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { test } from "node:test";

const baseUrl = process.env.CALENDAR_TEST_URL;
const adminEmail = process.env.CALENDAR_TEST_EMAIL;
const adminPassword = process.env.CALENDAR_TEST_PASSWORD;

function request(path: string, method = "GET", data?: unknown, cookie?: string) {
  return fetch(baseUrl + "/api/" + path, {
    method,
    headers: { "content-type": "application/json", origin: baseUrl!, ...(cookie ? { cookie } : {}) },
    ...(data === undefined ? {} : { body: JSON.stringify(data) }),
  });
}

async function signIn(email: string, password: string) {
  const response = await request("auth/sign-in/email", "POST", { email, password });
  assert.equal(response.status, 200, await response.clone().text());
  const cookie = response.headers.getSetCookie().find((value) => value.includes("session_token="))?.split(";")[0];
  assert.ok(cookie);
  return cookie;
}

test("location boundaries, lecturer access, room exclusion, calendar copy and series", {
  skip: !(baseUrl && adminEmail && adminPassword),
}, async () => {
  const admin = await signIn(adminEmail!, adminPassword!);
  const cleanup: string[] = [];
  async function create(path: string, data: unknown, cookie = admin, location?: string) {
    const response = await request(path + (location ? "?location_id=" + location : ""), "POST", data, cookie);
    assert.equal(response.status, 201, await response.clone().text());
    const item = await response.json();
    cleanup.unshift(path + "/" + item.id);
    return item;
  }

  try {
    const unique = randomUUID();
    const password = randomUUID();
    const partnerEmail = unique + "@partner.invalid";
    const lecturerEmail = unique + "@lecturer.invalid";
    const locationA = await create("locations", { name: "Test Standort A" });
    const locationB = await create("locations", { name: "Test Standort B" });
    const partnerData = { name: "Test Partner", location_id: locationA.id, email: partnerEmail, password };
    const partner = await create("partners", partnerData);
    assert.equal(partner.password, undefined);
    const partnerCookie = await signIn(partnerEmail, password);

    const me = await request("auth/me", "GET", undefined, partnerCookie);
    assert.equal(me.status, 200);
    assert.equal((await me.json()).location_id, locationA.id);

    const ownLocations = await request("locations", "GET", undefined, partnerCookie);
    assert.equal(ownLocations.status, 200);
    assert.deepEqual((await ownLocations.json()).map(({ id }: { id: string }) => id), [locationA.id]);
    assert.equal((await request("locations/" + locationB.id, "GET", undefined, partnerCookie)).status, 404);
    assert.equal((await request("locations", "POST", { name: "Denied" }, partnerCookie)).status, 403);

    const roomA = await create("rooms", { name: "A1" }, partnerCookie);
    const roomB = await create("rooms", { name: "B1" }, admin, locationB.id);
    const participant = await create("participants", {
      name: "Teilnehmer A", unavailabilities: [{ day_of_week: 0, start_time: "09:00", end_time: "10:00" }],
    }, partnerCookie);
    const lecturer = await create("lecturers", { name: "Dozent A", email: lecturerEmail, password }, partnerCookie);
    assert.equal(lecturer.user.email, lecturerEmail);
    assert.equal(lecturer.password, undefined);

    const calendar = await create("calendars", { name: "Original A" }, partnerCookie);
    const target = await create("calendars", { name: "Kopie A" }, partnerCookie);
    const foreign = await create("calendars", { name: "Kalender B" }, admin, locationB.id);
    const privateEvent = await create("events", {
      title: "Fremder Termin", date: "2030-12-02", start_time: "10:00", end_time: "11:00",
      calendar_id: foreign.id, room_id: roomB.id,
    }, admin, locationB.id);
    const publicEvent = await create("events", {
      title: "Eigener Termin", date: "2030-12-04", start_time: "12:00", end_time: "13:00",
      calendar_id: calendar.id, room_id: roomA.id, lecturer_id: lecturer.id, participant_id: participant.id,
    }, partnerCookie);
    assert.equal(publicEvent.location_id, locationA.id);

    const visible = await request("rooms", "GET", undefined, partnerCookie);
    assert.equal(visible.status, 200);
    assert.deepEqual((await visible.json()).map(({ id }: { id: string }) => id), [roomA.id]);
    for (const [path, method, data, status] of [
      ["partners", "GET", undefined, 403],
      ["rooms?location_id=" + locationB.id, "GET", undefined, 403],
      ["events/" + privateEvent.id, "GET", undefined, 404],
      ["events/" + privateEvent.id, "PUT", { title: "Cross-location" }, 404],
      ["events/" + privateEvent.id, "DELETE", undefined, 404],
      ["calendars/" + foreign.id + "/toggle", "PATCH", undefined, 404],
      ["rooms/" + roomB.id, "GET", undefined, 404],
      ["events/" + publicEvent.id, "PUT", { room_id: roomB.id }, 404],
      ["calendars/copy", "POST", { source_calendar_id: foreign.id, target_calendar_id: target.id }, 404],
    ] as const) {
      const response = await request(path, method, data, partnerCookie);
      assert.equal(response.status, status, path + " " + await response.text());
    }

    const busy = await request("events", "POST", {
      title: "Doppelt", date: "2030-12-04", start_time: "12:15", end_time: "12:30", room_id: roomA.id,
    }, partnerCookie);
    assert.equal(busy.status, 409, await busy.text());
    const count = await request("events?calendar_id=" + foreign.id, "GET", undefined, partnerCookie);
    assert.deepEqual(await count.json(), []);
    const exportDenied = await request("export/excel?location_id=" + locationB.id, "GET", undefined, partnerCookie);
    assert.equal(exportDenied.status, 403);

    const toggle = await request("calendars/" + calendar.id + "/toggle", "PATCH", undefined, partnerCookie);
    assert.equal(toggle.status, 200, await toggle.clone().text());
    assert.equal((await toggle.json()).is_active, false);
    const copy = await request("calendars/copy", "POST", {
      source_calendar_id: calendar.id, target_calendar_id: target.id, start_date: "2030-12-04", end_date: "2030-12-04",
    }, partnerCookie);
    assert.equal(copy.status, 200, await copy.clone().text());
    assert.equal((await copy.json()).copied, 1);
    const copied = await request("events?calendar_id=" + target.id, "GET", undefined, partnerCookie);
    const [item] = await copied.json();
    cleanup.unshift("events/" + item.id);
    assert.equal(item.lecturer_id, null);
    assert.equal(item.room_id, null);
    assert.equal(item.title, publicEvent.title);
    const repeatedCopy = await request("calendars/copy", "POST", {
      source_calendar_id: calendar.id, target_calendar_id: target.id, start_date: "2030-12-04", end_date: "2030-12-04",
    }, partnerCookie);
    assert.equal(repeatedCopy.status, 200);
    assert.equal((await repeatedCopy.json()).copied, 0);

    const preview = await request("series/generate", "POST", {
      title: "Serie", participant_id: participant.id, lecturer_id: lecturer.id, room_id: roomA.id,
      calendar_id: calendar.id, start_date: "2030-12-02", end_date: "2030-12-06", ue_count: 1,
      day_times: { "0": "09:15", "2": "12:30", "4": "14:30" },
    }, partnerCookie);
    assert.equal(preview.status, 200, await preview.clone().text());
    const proposals = await preview.json();
    assert.equal(proposals.total_conflicts, 2);
    assert.match(proposals.conflicts[0].conflict_reasons.join(" "), /nicht verfügbar/);
    assert.match(proposals.conflicts[1].conflict_reasons.join(" "), /Raum ist bereits belegt/);
    assert.equal(proposals.generated_events[0].date, "2030-12-06");
    assert.equal(proposals.generated_events[0].end_time, "15:15");
    assert.equal(proposals.generated_events[0].participant_name, participant.name);
    assert.equal(proposals.generated_events[0].lecturer_name, lecturer.name);
    const defaultSeries = await request("series/generate", "POST", {
      participant_id: participant.id, start_date: "2030-12-06", end_date: "2030-12-06",
      day_times: { "4": "10:00" },
    }, partnerCookie);
    assert.equal(defaultSeries.status, 200);
    const [defaultEvent] = (await defaultSeries.json()).generated_events;
    assert.equal(defaultEvent.title, "Termin");
    assert.equal(defaultEvent.end_time, "11:30");
    const rejectedSeries = await request("series/create", "POST", [{
      ...proposals.generated_events[0], date: "2030-12-02", start_time: "09:15", end_time: "09:59",
    }], partnerCookie);
    assert.equal(rejectedSeries.status, 409);

    const save = await request("series/create", "POST", proposals.generated_events, partnerCookie);
    assert.equal(save.status, 201, await save.clone().text());
    const [saved] = (await save.json()).events;
    cleanup.unshift("events/" + saved.id);

    const partialUpdate = await request("partners/" + partner.id, "PUT", { name: "Partner umbenannt" }, admin);
    assert.equal(partialUpdate.status, 200, await partialUpdate.clone().text());
    assert.equal((await partialUpdate.json()).location_id, locationA.id);
    // Administrative edits revoke the existing session.
    const currentPartnerCookie = await signIn(partnerEmail, password);
    const planner = await request("ai/schedule-suggestions", "POST", {
      participant_id: participant.id, room_id: roomA.id, calendar_id: calendar.id,
      start_date: "2030-12-05", end_date: "2030-12-05", time_restriction_start: "17:30", time_restriction_end: "19:00",
      duration_minutes: 45, sessions_count: 1,
    }, currentPartnerCookie);
    assert.equal(planner.status, 200, await planner.clone().text());
    const [suggestion] = (await planner.json()).suggestions;
    assert.equal(suggestion.start_time, "17:30");
    assert.equal(suggestion.room_id, roomA.id);
    assert.equal(suggestion.calendar_id, calendar.id);

    if (process.env.CALENDAR_TEST_OPENAI_STUB === "1") {
      const interpreted = await request("ai/interpret-chat", "POST", {
        message: "Teilnehmer A in A1, drei Termine von 17:30 bis 19:00",
      }, currentPartnerCookie);
      assert.equal(interpreted.status, 200, await interpreted.clone().text());
      assert.deepEqual(await interpreted.json(), {
        understood: true, summary: "Drei Termine", participant_id: participant.id, room_id: roomA.id,
        sessions_count: 3, duration_minutes: 90, ue_per_session: 2,
        start_date: "2030-12-05", end_date: "2030-12-20",
        earliest_start: "17:30", latest_end: "19:00",
        time_restriction_start: "17:30", time_restriction_end: "19:00",
      });
      const invalid = await request("ai/interpret-chat", "POST", { message: "Ungültige Zeitspanne" }, currentPartnerCookie);
      assert.equal((await invalid.json()).understood, false);
    }

    const copyShifted = await request("calendars/copy", "POST", {
      source_calendar_id: calendar.id, target_calendar_id: target.id, start_date: "2030-12-04",
      end_date: "2030-12-04", offset_days: 7, include_room: true, include_lecturer: true, include_participant: true,
    }, currentPartnerCookie);
    assert.equal(copyShifted.status, 200, await copyShifted.clone().text());
    assert.equal((await copyShifted.json()).copied, 1);
    const shifted = await request("events?calendar_id=" + target.id + "&start_date=2030-12-11", "GET", undefined, currentPartnerCookie);
    const [shiftedItem] = await shifted.json();
    cleanup.unshift("events/" + shiftedItem.id);
    assert.equal(shiftedItem.room_id, roomA.id);
    assert.equal(shiftedItem.participant_id, participant.id);
    assert.equal(shiftedItem.lecturer_id, lecturer.id);

    const lecturerCookie = await signIn(lecturerEmail, password);
    const own = await request("lecturer/my-events?lecturer_id=" + randomUUID(), "GET", undefined, lecturerCookie);
    assert.equal(own.status, 200, await own.clone().text());
    assert.deepEqual((await own.json()).map(({ id }: { id: string }) => id), [publicEvent.id, saved.id, shiftedItem.id]);
    for (const [path, method] of [["events", "GET"], ["rooms", "GET"], ["events/" + publicEvent.id, "DELETE"], ["export/pdf", "GET"]]) {
      assert.equal((await request(path, method, undefined, lecturerCookie)).status, 403);
    }
    const lecturerPage = await fetch(baseUrl + "/", { headers: { cookie: lecturerCookie } });
    assert.match(await lecturerPage.text(), /Meine Termine/);

    const inactive = await request("partners/" + partner.id, "PUT", { ...partnerData, is_active: false }, admin);
    assert.equal(inactive.status, 200, await inactive.clone().text());
    assert.equal((await request("events", "GET", undefined, currentPartnerCookie)).status, 401);
    const disabledSignIn = await request("auth/sign-in/email", "POST", { email: partnerEmail, password });
    assert.equal(disabledSignIn.ok, false);
    assert.equal(disabledSignIn.headers.getSetCookie().some((cookie) => cookie.includes("session_token=")), false);

    const revokeLecturer = await request("lecturers/" + lecturer.id, "PUT", { name: lecturer.name, email: null }, admin);
    assert.equal(revokeLecturer.status, 200, await revokeLecturer.clone().text());
    assert.equal((await revokeLecturer.json()).user, null);
    assert.equal((await request("lecturer/my-events", "GET", undefined, lecturerCookie)).status, 401);

    const roomEdit = await request("rooms/" + roomA.id, "PUT", { name: "Raum A", capacity: 18 }, admin);
    assert.equal(roomEdit.status, 200, await roomEdit.clone().text());
    assert.equal((await roomEdit.json()).capacity, 18);
    assert.equal((await request("rooms/" + roomA.id, "DELETE", undefined, admin)).status, 200);
    const withoutRoom = await request("events/" + publicEvent.id, "GET", undefined, admin);
    assert.equal((await withoutRoom.json()).room_id, null);
  } finally {
    for (const path of cleanup) await request(path, "DELETE", undefined, admin);
    await request("auth/sign-out", "POST", {}, admin);
  }
});
