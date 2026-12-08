import assert from "node:assert/strict";
import { test } from "node:test";
import ExcelJS from "exceljs";
import { decodePDFRawStream, PDFArray, PDFDocument, PDFRawStream } from "pdf-lib";

async function pdfHasText(buffer: ArrayBuffer, expected: string) {
  const document = await PDFDocument.load(buffer);
  const contents = document.getPage(0).node.Contents();
  assert.ok(contents instanceof PDFArray);
  const operators = contents.asArray().map((entry) => {
    const stream = document.context.lookup(entry);
    assert.ok(stream instanceof PDFRawStream);
    return Buffer.from(decodePDFRawStream(stream).decode()).toString("ascii");
  }).join("\n");
  assert.ok(operators.includes(Buffer.from(expected, "latin1").toString("hex").toUpperCase()), expected);
}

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
    assert.equal((await suggestions.json()).suggestions[0].start_time, "11:30");

    const dateQuery = "participant_id=" + participant.id + "&start_date=" + date;
    const excel = await request("export/excel?" + dateQuery);
    assert.equal(excel.status, 200);
    assert.match(excel.headers.get("content-disposition") ?? "", /^attachment; filename="termine_\d{8}\.xlsx"$/);
    const workbook = new ExcelJS.Workbook();
    await workbook.xlsx.load(await excel.arrayBuffer());
    const sheet = workbook.getWorksheet("Termine");
    assert.ok(sheet);
    assert.equal(sheet.getCell("B2").value, "Mo");
    assert.equal(sheet.getCell("A1").fill.type, "pattern");
    assert.equal(sheet.getCell("A1").font.color?.argb, "FFFFFFFF");
    const summary = workbook.getWorksheet("Zusammenfassung");
    assert.ok(summary);
    assert.equal(summary.getCell("B4").value, 1);
    assert.equal(summary.getCell("B5").value, "1.0 UE (45 Min)");

    const pdf = await request("export/pdf?" + dateQuery);
    assert.equal(pdf.status, 200);
    assert.match(pdf.headers.get("content-disposition") ?? "", /^attachment; filename="termine_\d{8}\.pdf"$/);
    const pdfData = await pdf.arrayBuffer();
    await pdfHasText(pdfData, "Termine: Test-Teilnehmer");
    await pdfHasText(pdfData, "Zeitraum: 2030-12-02 bis Ende");

    const approved = await request("ai/schedule-suggestions", "POST", {
      participant_id: participant.id, lecturer_ids: [lecturer.id],
      start_date: date, end_date: date, duration_minutes: 90, sessions_count: 7, approved_ue: 5,
    });
    assert.equal(approved.status, 200);
    assert.equal((await approved.json()).suggestions.length, 2);
  } finally {
    for (const [path, id] of cleanup) await request(path + "/" + id, "DELETE");
    await request("auth/sign-out", "POST", {});
  }
});
