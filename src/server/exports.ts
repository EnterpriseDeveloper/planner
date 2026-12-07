import ExcelJS from "exceljs";
import { breakTextIntoLines, PDFDocument, StandardFonts } from "pdf-lib";
import { getDb } from "./db";
import { eventFilter, eventOrder } from "./events";
import { HttpError } from "./http";
import { toMinutes } from "./scheduling";

const dateLabel = new Intl.DateTimeFormat("de-DE", {
  day: "2-digit", month: "2-digit", year: "numeric", timeZone: "UTC",
});
const reportDateTime = new Intl.DateTimeFormat("de-DE", {
  day: "2-digit", month: "2-digit", year: "numeric",
  hour: "2-digit", minute: "2-digit", timeZone: "Europe/Berlin",
});
const weekday = new Intl.DateTimeFormat("de-DE", { weekday: "long", timeZone: "UTC" });
const columns = ["Datum", "Wochentag", "Von", "Bis", "Dauer (Min)", "Titel", "Dozent", "Teilnehmer"];
type Row = (string | number)[];

async function excel(rows: Row[], totalMinutes: number) {
  const workbook = new ExcelJS.Workbook();
  const sheet = workbook.addWorksheet("Termine");
  sheet.columns = columns.map((header, index) => ({ header, width: index < 5 ? 15 : 30 }));
  sheet.getRow(1).font = { bold: true };
  sheet.views = [{ state: "frozen", ySplit: 1 }];
  sheet.addRows(rows);
  const summary = workbook.addWorksheet("Zusammenfassung");
  summary.columns = [{ width: 44 }, { width: 27 }];
  summary.getCell("A1").value = "Bildungsakademie Kiel - Terminübersicht";
  summary.getCell("A1").font = { bold: true, size: 14 };
  summary.getCell("A3").value = "Erstellt am:";
  summary.getCell("B3").value = reportDateTime.format(new Date()).replace(", ", " ");
  summary.getCell("A4").value = "Anzahl Termine:";
  summary.getCell("B4").value = rows.length;
  summary.getCell("A5").value = "Gesamt UE:";
  summary.getCell("B5").value = (totalMinutes / 45).toFixed(1) + " UE (" + totalMinutes + " Min)";
  return new Uint8Array(await workbook.xlsx.writeBuffer());
}

async function pdf(rows: Row[], title: string, period: string | null) {
  const document = await PDFDocument.create();
  const font = await document.embedFont(StandardFonts.Helvetica);
  const supported = new Set(font.getCharacterSet());
  const display = (cell: string | number) => Array.from(String(cell), (character) =>
    supported.has(character.codePointAt(0)!) ? character : "?"
  ).join("");
  function fit(text: string, size: number, width: number) {
    if (font.widthOfTextAtSize(text, size) <= width) return text;
    while (font.widthOfTextAtSize(text + "…", size) > width) text = text.slice(0, -1);
    return text + "…";
  }
  const widths = [70, 65, 38, 38, 62, 166, 112, 145];
  const titleSize = 18;
  const titleLineHeight = 21;
  const titleLines = breakTextIntoLines(display(title), [" "], 766,
    (text) => font.widthOfTextAtSize(text, titleSize)).slice(0, 4);
  const titleText = titleLines.map((line) => fit(line, titleSize, 766)).join("\n");
  const subtitleY = 548 - titleLines.length * titleLineHeight;
  const tableY = subtitleY - (period ? 41 : 24);
  const rowsPerPage = Math.floor((tableY - 38) / 16);
  for (let offset = 0; offset < rows.length || offset === 0; offset += rowsPerPage) {
    const page = document.addPage([842, 595]);
    page.drawText(titleText, { x: 38, y: 551, size: titleSize, font, lineHeight: titleLineHeight });
    page.drawText("Bildungsakademie Kiel", { x: 38, y: subtitleY, size: 10, font });
    if (period) page.drawText(period, { x: 38, y: subtitleY - 17, size: 10, font });
    if (!rows.length) {
      page.drawText("Keine Termine gefunden", { x: 38, y: tableY, size: 10, font });
      break;
    }
    [columns, ...rows.slice(offset, offset + rowsPerPage)].forEach((row, i) => {
      let x = 38;
      row.forEach((value, j) => {
        page.drawText(fit(display(value), 9, widths[j] - 8), { x, y: tableY - i * 16, size: 9, font });
        x += widths[j];
      });
    });
  }
  return new Uint8Array(await document.save());
}

export async function exportSchedule(request: Request, format: string) {
  if (format !== "pdf" && format !== "excel") throw new HttpError(404, "Format nicht gefunden");
  const db = getDb();
  const where = eventFilter(request);
  const events = await db.event.findMany({
    where,
    include: { lecturer: { select: { name: true } }, participant: { select: { name: true } } },
    orderBy: eventOrder,
  });
  const rows = events.map((item) => {
    const day = new Date(item.date + "T00:00:00Z");
    return [
      dateLabel.format(day), weekday.format(day), item.start_time, item.end_time,
      toMinutes(item.end_time) - toMinutes(item.start_time), item.title,
      item.lecturer?.name ?? "", item.participant?.name ?? "",
    ];
  });
  let data: Uint8Array<ArrayBuffer>;
  if (format === "excel") {
    const totalMinutes = events.reduce(
      (total, event) => total + toMinutes(event.end_time) - toMinutes(event.start_time), 0,
    );
    data = await excel(rows, totalMinutes);
  } else {
    const params = new URL(request.url).searchParams;
    const participantId = params.get("participant_id");
    const lecturerId = params.get("lecturer_id");
    const participant = participantId
      ? await db.participant.findUnique({ where: { id: participantId }, select: { name: true } })
      : null;
    const lecturer = !participant && lecturerId
      ? await db.lecturer.findUnique({ where: { id: lecturerId }, select: { name: true } })
      : null;
    const person = participant ?? lecturer;
    const start = params.get("start_date");
    const end = params.get("end_date");
    const period = start || end ? "Zeitraum: " + (start ?? "Anfang") + " bis " + (end ?? "Ende") : null;
    data = await pdf(rows, person ? "Termine: " + person.name : "Terminübersicht", period);
  }
  return new Response(data, {
    headers: {
      "Content-Type": format === "pdf" ? "application/pdf" : "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "Content-Disposition": 'attachment; filename="termine.' + (format === "pdf" ? "pdf" : "xlsx") + '"',
      "Cache-Control": "private, no-store",
    },
  });
}
