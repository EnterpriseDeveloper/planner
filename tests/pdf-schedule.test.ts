import assert from "node:assert/strict";
import { test } from "node:test";
import { decodePDFRawStream, PDFArray, PDFDocument, PDFRawStream } from "pdf-lib";
import { renderSchedulePdf, schedulePdfFilename } from "../src/server/pdf-schedule.ts";

const exportedAt = new Date("2026-12-07T10:57:00Z");
const fixture = { date: "2026-11-05", start_time: "11:00", end_time: "14:00", title: "Termin" };

function pageText(document: PDFDocument, pageNumber: number) {
  const contents = document.getPage(pageNumber).node.Contents();
  assert.ok(contents instanceof PDFArray);
  return contents.asArray().flatMap((entry) => {
    const stream = document.context.lookup(entry);
    assert.ok(stream instanceof PDFRawStream);
    const operators = Buffer.from(decodePDFRawStream(stream).decode()).toString("ascii");
    return [...operators.matchAll(/<([0-9A-F]+)> Tj/g)].map((match) =>
      Buffer.from(match[1], "hex").toString("latin1"));
  });
}

test("matches the old A4 PDF columns, date, time range and dated footer", async () => {
  const document = await PDFDocument.load(await renderSchedulePdf({
    events: [fixture], title: "Termine: Beispiel", period: null, exportedAt,
  }));
  const { width, height } = document.getPage(0).getSize();
  assert.equal(Math.round(width), 595);
  assert.equal(Math.round(height), 842);
  assert.equal(schedulePdfFilename(new Date("2026-12-06T23:57:00Z")), "termine_20261207.pdf");
  assert.deepEqual(pageText(document, 0), [
    "Termine: Beispiel", "Bildungsakademie Kiel",
    "Datum", "Uhrzeit", "Titel", "Dozent", "Teilnehmer",
    "Donnerstag, 5. November 2026", "11:00 - 14:00", "Termin", "-", "-",
    "Erstellt am 07.12.2026 um 11:57 Uhr | 1 Termine",
  ]);
});

test("repeats the table header and includes the footer once across multiple pages", async () => {
  const document = await PDFDocument.load(await renderSchedulePdf({
    events: Array.from({ length: 60 }, (_, index) => ({ ...fixture, title: "Einzelcoaching " + (index + 1) })),
    title: "Terminübersicht", period: "Zeitraum: Anfang bis 2026-12-07", exportedAt,
  }));
  assert.ok(document.getPageCount() > 1);
  const pages = document.getPages().map((_, index) => pageText(document, index));
  assert.ok(pages.every((lines) => lines.includes("Uhrzeit")));
  assert.ok(pages[0].includes("Zeitraum: Anfang bis 2026-12-07"));
  assert.equal(pages.flat().filter((line) => line.startsWith("Erstellt am")).length, 1);
  assert.equal(pages.flat().filter((line) => line.startsWith("Einzelcoaching")).length, 60);
});

test("keeps the original table and period when the export is empty", async () => {
  const document = await PDFDocument.load(await renderSchedulePdf({
    events: [], title: "Terminübersicht", period: "Zeitraum: 2026-12-07 bis Ende", exportedAt,
  }));
  assert.ok(pageText(document, 0).includes("Keine Termine gefunden"));
  assert.ok(pageText(document, 0).includes("Erstellt am 07.12.2026 um 11:57 Uhr | 0 Termine"));
});
